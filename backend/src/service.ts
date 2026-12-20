import {
  type Invitation,
  type Person,
  type State,
  type UserRecord,
  audit,
  normalizeState,
  roles,
} from "../../packages/shared.ts";
import type {
  ShelterWeatherRecord,
  WeatherConfig,
} from "../../packages/weather-types.ts";
import {
  Problem,
  acceptInvitation,
  change,
  hash,
  seed,
} from "./domain.ts";
import {
  SYSTEM_OPS,
  authorize,
  resolveLocalPrincipal,
} from "./auth.ts";
import {
  projectMatches,
  projectSites,
  projectState,
  projectUsers,
} from "./projections.ts";

export type Result = {
  status: number;
  message: string;
  pin?: string;
  inviteToken?: string;
  version?: number;
  user?: UserRecord;
  invitation?: Omit<Invitation, "tokenHash">;
};

export type Receipt = { digest: string; result: Result };

export type InviteLookup = {
  scope: string;
  invitationId: string;
  ttl?: number;
};

export interface DB {
  read(scope: string): Promise<State>;
  receipt(scope: string, key: string): Promise<Receipt | undefined>;
  write(old: State, next: State, key: string, r: Receipt): Promise<void>;
  getInvite?(tokenHash: string): Promise<InviteLookup | undefined>;
  putInvite?(tokenHash: string, lookup: InviteLookup): Promise<void>;
  writeStateOnly?(old: State, next: State): Promise<void>;
}

const VALID_IDEMPOTENCY_KEY = /^[a-zA-Z0-9-]{8,80}$/;

function stripPath(rawPath: string): string {
  const q = rawPath.indexOf("?");
  return q >= 0 ? rawPath.slice(0, q) : rawPath;
}

function effectiveCedarOp(
  op: string,
  body: Record<string, unknown>,
  s: State,
): string {
  if (op === "site_status") {
    if (body.status === "archived") return "site_archive";
    const targetSite = s.sites.find((x) => x.id === body.site);
    if (targetSite?.status === "archived") return "site_archive";
  }
  return op;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return (
    "{" +
    keys
      .map((k) => JSON.stringify(k) + ":" + canonicalJson(obj[k]))
      .join(",") +
    "}"
  );
}

function stripInviteHash(
  inv: Invitation | undefined,
): Omit<Invitation, "tokenHash"> | undefined {
  if (!inv) return undefined;
  const { tokenHash: _hash, ...rest } = inv;
  return rest;
}

export async function request(
  db: DB,
  p: Person,
  rawPath: string,
  body?: Record<string, unknown>,
  key = "",
  options?: {
    trustedJwt?: boolean;
    weatherMap?: Record<string, ShelterWeatherRecord>;
    weatherConfig?: WeatherConfig;
    digestBody?: Record<string, unknown>;
  },
) {
  const path = stripPath(rawPath);
  const s = normalizeState(await db.read(p.scope));
  const actor =
    p.role === "system" || options?.trustedJwt ? p : resolveLocalPrincipal(p, s);

  if (!body) {
    if (path === "/api/audit/verify") {
      authorize(actor, s, "audit_verify");
      return {
        status: 200,
        errors: audit(s),
        version: s.version,
        checkedAt: Date.now(),
      };
    }
    if (path === "/api/matches") {
      authorize(actor, s, "matches");
      return {
        status: 200,
        items: projectMatches(
          s,
          actor,
          options?.weatherMap,
          options?.weatherConfig,
        ),
      };
    }
    if (path === "/api/users") {
      authorize(actor, s, "users_read");
      return { status: 200, ...projectUsers(s, actor) };
    }
    if (path === "/api/sites") {
      authorize(actor, s, "read");
      return { status: 200, sites: projectSites(s, actor) };
    }
    if (path === "/api/dashboard") {
      authorize(actor, s, "read");
      return { status: 200, state: projectState(s, actor), person: actor };
    }
    throw new Problem("Not found", 404);
  }

  if (!VALID_IDEMPOTENCY_KEY.test(key)) {
    throw new Problem("Idempotency key required", 422);
  }
  const op = path === "/api/claims" ? "claim" : String(body.op || "");
  if ((SYSTEM_OPS as readonly string[]).includes(op) && actor.role !== "system") {
    throw new Problem("Scheduled service only", 403);
  }
  const cedarOp = effectiveCedarOp(op, body, s);
  authorize(actor, s, cedarOp);

  const k = hash(actor.id + ":" + key);
  const digest = hash(canonicalJson([path, options?.digestBody ?? body]));
  const replay = (r: Receipt) => {
    if (r.digest !== digest) {
      throw new Problem("Key already used for another action", 422);
    }
    return r.result;
  };

  const saved = await db.receipt(actor.scope, k);
  if (saved) return replay(saved);

  const { s: next, pin, inviteToken, error, targetUser, invitation } = change(
    s,
    actor,
    { ...body, op },
    undefined,
    options?.weatherMap || options?.weatherConfig
      ? {
          weatherMap: options.weatherMap,
          weatherConfig: options.weatherConfig,
        }
      : undefined,
  );
  const safeInvitation = stripInviteHash(invitation);
  const storedResult: Result = {
    status: error ? 403 : op === "claim" ? 201 : 200,
    message: error || "Saved",
    version: next.version,
    ...(targetUser ? { user: targetUser } : {}),
    ...(safeInvitation ? { invitation: safeInvitation } : {}),
  };

  try {
    await db.write(s, next, k, { digest, result: storedResult });
  } catch (e) {
    const r = await db.receipt(actor.scope, k);
    if (r) return replay(r);
    throw e;
  }

  if (op === "invite_create" && invitation?.tokenHash && db.putInvite) {
    await db.putInvite(invitation.tokenHash, {
      scope: next.scope,
      invitationId: invitation.id,
      ttl: Math.floor(invitation.expiresAt / 1000),
    });
  }

  return {
    ...storedResult,
    ...(pin ? { pin } : {}),
    ...(inviteToken ? { inviteToken } : {}),
  };
}

export async function previewInvitationByToken(
  db: DB,
  token: string,
  now = Date.now(),
) {
  if (typeof token !== "string" || token.length < 16 || token.length > 200) {
    throw new Problem("Invalid invitation token.", 422);
  }
  const tokenHash = hash(token);
  const lookup = await db.getInvite?.(tokenHash);
  if (!lookup) throw new Problem("Invitation not found.", 404);
  const s = normalizeState(await db.read(lookup.scope));
  const inv = s.invitations.find((x) => x.id === lookup.invitationId);
  if (!inv || inv.tokenHash !== tokenHash) {
    throw new Problem("Invitation not found.", 404);
  }
  const expired = inv.expiresAt <= now;
  const effectiveStatus =
    expired && (inv.status === "pending" || inv.status === "approved")
      ? "expired"
      : inv.status;
  return {
    scope: s.scope,
    role: inv.role,
    status: effectiveStatus,
    expiresAt: inv.expiresAt,
    siteCount: inv.siteIds.length,
  };
}

export async function acceptInvitationByToken(
  db: DB,
  params: { token: string; username: string; displayName?: string },
  now = Date.now(),
) {
  if (
    typeof params.token !== "string" ||
    params.token.length < 16 ||
    params.token.length > 200
  ) {
    throw new Problem("Invalid invitation token.", 422);
  }
  const tokenHash = hash(params.token);
  const lookup = await db.getInvite?.(tokenHash);
  if (!lookup) throw new Problem("Invitation not found.", 404);
  const s = normalizeState(await db.read(lookup.scope));
  const { s: next, user, invitation } = acceptInvitation(
    s,
    {
      tokenHash,
      username: params.username,
      displayName: params.displayName,
    },
    now,
  );
  if (db.writeStateOnly) {
    await db.writeStateOnly(s, next);
  } else {
    const k = hash("invite:" + tokenHash);
    await db.write(s, next, k, {
      digest: k,
      result: { status: 201, message: "Invitation accepted", version: next.version },
    });
  }
  return {
    scope: next.scope,
    user,
    invitation: stripInviteHash(invitation)!,
  };
}

export class Memory implements DB {
  boards = new Map<string, State>();
  keys = new Map<string, Receipt>();
  invites = new Map<string, InviteLookup>();

  async read(scope: string) {
    if (!this.boards.has(scope)) this.boards.set(scope, seed(scope));
    return this.boards.get(scope)!;
  }

  async receipt(scope: string, k: string) {
    return this.keys.get(scope + k);
  }

  async write(old: State, next: State, k: string, r: Receipt) {
    if (this.boards.get(old.scope)?.version !== old.version) {
      throw new Problem(
        "Another volunteer updated the board. Review and retry.",
      );
    }
    this.boards.set(old.scope, next);
    this.keys.set(old.scope + k, r);
  }

  async writeStateOnly(old: State, next: State) {
    if (this.boards.get(old.scope)?.version !== old.version) {
      throw new Problem("Board updated. Refresh and retry.");
    }
    this.boards.set(old.scope, next);
  }

  async getInvite(tokenHash: string) {
    return this.invites.get(tokenHash);
  }

  async putInvite(tokenHash: string, lookup: InviteLookup) {
    this.invites.set(tokenHash, lookup);
  }
}

export async function sweep(db: DB, scope: string, maxBatches = 50) {
  let conflicts = 0;
  for (let i = 0; i < maxBatches; i++) {
    const s = normalizeState(await db.read(scope));
    const now = Date.now();
    const hasExpired = s.claims.some(
      (c) => c.status === "Reserved" && c.expires <= now,
    );
    if (!hasExpired) return;
    try {
      await request(
        db,
        { id: "Scheduler", role: "system", scope },
        "/api/action",
        { op: "expire", version: s.version, maxCount: 40 },
        crypto.randomUUID(),
      );
      conflicts = 0;
    } catch (e) {
      if (e instanceof Problem && e.status === 409 && ++conflicts <= 5) {
        continue;
      }
      throw e;
    }
  }
}

export { authorize } from "./auth.ts";

export function isKnownRole(role: string): boolean {
  return (roles as readonly string[]).includes(role);
}
