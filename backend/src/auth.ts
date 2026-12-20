import { isAuthorized } from "@cedar-policy/cedar-wasm/nodejs";
import {
  type Claim,
  type Lot,
  type Person,
  type PhotoRecord,
  type PrincipalRole,
  type Role,
  type State,
  clean,
  isActiveSite,
  roleRank,
  roles,
  stock,
  userSiteIds,
} from "../../packages/shared.ts";
import { Problem } from "./domain.ts";

export const SYSTEM_OPS = ["expire", "weather"] as const;

const ROLE_SET: ReadonlySet<string> = new Set(roles);
const SCOPE_PART_RE = /^[\w-]{1,60}$/;

const ADMIN_OPS = [
  "read",
  "matches",
  "users_read",
  "audit_verify",
  "weather_read",
  "weather_refresh",
  "weather_config",
  "socket",
  "profile_update",
  "site",
  "site_update",
  "site_status",
  "site_archive",
  "intake",
  "lot_update",
  "wash",
  "lot_archive",
  "need",
  "edit",
  "need_status",
  "rotate",
  "shift",
  "claim",
  "pickup",
  "transit",
  "release",
  "extend",
  "deliver",
  "ack",
  "reroute",
  "user_update",
  "user_role",
  "user_status",
  "invite_create",
  "invite_status",
  "upload_lot",
  "upload_delivery",
  "upload_view",
] as const;

const COORDINATOR_OPS = [
  "read",
  "matches",
  "users_read",
  "weather_read",
  "socket",
  "profile_update",
  "site",
  "site_update",
  "site_status",
  "intake",
  "lot_update",
  "wash",
  "lot_archive",
  "need",
  "edit",
  "need_status",
  "rotate",
  "shift",
  "claim",
  "pickup",
  "transit",
  "release",
  "extend",
  "deliver",
  "ack",
  "reroute",
  "user_update",
  "user_status",
  "invite_create",
  "invite_status",
  "upload_lot",
  "upload_delivery",
  "upload_view",
] as const;

const POINT_MANAGER_OPS = [
  "read",
  "weather_read",
  "socket",
  "profile_update",
  "intake",
  "lot_update",
  "wash",
  "lot_archive",
  "upload_lot",
  "upload_view",
] as const;

const SHELTER_STAFF_OPS = [
  "read",
  "weather_read",
  "socket",
  "profile_update",
  "need",
  "edit",
  "need_status",
  "rotate",
  "upload_view",
] as const;

const VOLUNTEER_OPS = [
  "read",
  "matches",
  "socket",
  "profile_update",
  "shift",
  "claim",
  "pickup",
  "transit",
  "release",
  "extend",
  "deliver",
  "ack",
  "reroute",
  "upload_delivery",
  "upload_view",
] as const;

function actionSet(ops: readonly string[]): string {
  return "[" + ops.map((op) => `Action::"${op}"`).join(", ") + "]";
}

const STATIC_POLICIES = `
permit(principal, action, resource)
when {
  context.scope == context.target &&
  context.role == "system" &&
  action in ${actionSet(SYSTEM_OPS)}
};

permit(principal, action, resource)
when {
  context.scope == context.target &&
  context.accountStatus == "active" &&
  (
    (context.role == "admin" && action in ${actionSet(ADMIN_OPS)}) ||
    (context.role == "coordinator" && action in ${actionSet(COORDINATOR_OPS)}) ||
    (context.role == "point_manager" && action in ${actionSet(POINT_MANAGER_OPS)}) ||
    (context.role == "shelter_staff" && action in ${actionSet(SHELTER_STAFF_OPS)}) ||
    (context.role == "volunteer" && action in ${actionSet(VOLUNTEER_OPS)})
  )
};

forbid(principal, action, resource)
when {
  context.role != "system" &&
  action in ${actionSet(SYSTEM_OPS)}
};
`;

export function isPrivilegedRole(role: string): boolean {
  return role === "admin" || role === "coordinator";
}

export function manageableRoles(actorRole: PrincipalRole): Role[] {
  if (actorRole === "admin") return [...roles];
  if (actorRole === "coordinator") {
    return ["point_manager", "shelter_staff", "volunteer"];
  }
  return [];
}

function collectRoleTokens(value: string, out: Set<Role>): void {
  const parts = value.split(/[\s,[\]]+/);
  for (const part of parts) {
    if (part && ROLE_SET.has(part)) {
      out.add(part as Role);
    }
  }
}

export function parseCognitoGroups(raw: unknown): Role[] {
  const found = new Set<Role>();
  if (typeof raw === "string") {
    collectRoleTokens(raw, found);
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        collectRoleTokens(item, found);
      }
    }
  }
  return [...found];
}

function minPrivilegeRole(jwtRole: Role, recordRole: Role): Role {
  if (jwtRole === recordRole) return jwtRole;
  const jwtRank = roleRank[jwtRole];
  const recordRank = roleRank[recordRole];
  if (recordRank < jwtRank) return recordRole;
  if (jwtRank < recordRank) return jwtRole;
  return "volunteer";
}

export function resolvePrincipalFromJwt(
  jwt: Record<string, unknown>,
  s: State,
): Person {
  if (jwt.token_use !== "id") {
    throw new Problem("Invalid token type", 403);
  }
  const org = jwt["custom:orgId"];
  const city = jwt["custom:cityCode"];
  if (
    typeof org !== "string" ||
    typeof city !== "string" ||
    !SCOPE_PART_RE.test(org) ||
    !SCOPE_PART_RE.test(city)
  ) {
    throw new Problem("Missing organization or city", 403);
  }
  const scope = org + "#" + city;
  const groups = parseCognitoGroups(jwt["cognito:groups"]);
  if (groups.length === 0) {
    throw new Problem("No assigned group", 403);
  }
  if (groups.length > 1) {
    throw new Problem(
      "Ambiguous role assignment. Contact an administrator.",
      403,
    );
  }
  const jwtRole = groups[0];
  const username =
    typeof jwt["cognito:username"] === "string"
      ? jwt["cognito:username"].trim()
      : "";
  const sub = typeof jwt.sub === "string" ? jwt.sub.trim() : "";
  const id = username || sub;
  if (!id) {
    throw new Problem("Missing user identifier", 403);
  }

  const jwtDisplayName =
    typeof jwt.name === "string" && jwt.name.trim()
      ? jwt.name.trim()
      : undefined;
  const jwtEmail =
    typeof jwt.email === "string" && jwt.email.trim()
      ? jwt.email.trim()
      : undefined;

  const record =
    s.scope === scope ? s.users.find((u) => u.id === id) : undefined;

  if (record) {
    if (record.status !== "active") {
      throw new Problem(
        "Account is " + record.status + ". Contact an administrator.",
        403,
      );
    }
    const siteIds = [...record.siteIds];
    return {
      scope,
      id,
      role: minPrivilegeRole(jwtRole, record.role),
      siteIds,
      site: siteIds[0],
      status: "active",
      displayName: record.displayName || jwtDisplayName,
      email: record.email || jwtEmail,
    };
  }

  const rawSite =
    typeof jwt["custom:site"] === "string" ? jwt["custom:site"].trim() : "";
  const siteIds = rawSite ? [rawSite] : [];
  return {
    scope,
    id,
    role: jwtRole,
    siteIds,
    site: siteIds[0],
    status: "active",
    displayName: jwtDisplayName,
    email: jwtEmail,
  };
}

export function resolveLocalPrincipal(p: Person, s: State): Person {
  if (p.role === "system") return p;
  const record =
    s.scope === p.scope ? s.users.find((u) => u.id === p.id) : undefined;
  if (record) {
    if (record.status !== "active") {
      throw new Problem(
        "Account is " + record.status + ". Contact an administrator.",
        403,
      );
    }
    const siteIds = [...record.siteIds];
    return {
      ...p,
      role: record.role,
      siteIds,
      site: siteIds[0],
      status: record.status,
      displayName: record.displayName,
      email: record.email,
    };
  }
  return {
    ...p,
    siteIds: [...userSiteIds(p)],
    status: p.status ?? "active",
  };
}

export function authorize(p: Person, s: State, op: string): void {
  if (!op) {
    throw new Problem("Access denied", 403);
  }
  const record =
    p.role !== "system" && s.scope === p.scope
      ? s.users.find((u) => u.id === p.id)
      : undefined;
  const accountStatus =
    p.role === "system"
      ? "active"
      : record && record.status !== "active"
        ? record.status
        : (p.status ?? record?.status ?? "active");

  const result = isAuthorized({
    principal: { type: "User", id: p.id },
    action: { type: "Action", id: op },
    resource: { type: "Board", id: s.scope },
    entities: [],
    policies: { staticPolicies: STATIC_POLICIES },
    context: {
      role: p.role,
      scope: p.scope,
      target: s.scope,
      operation: op,
      accountStatus,
    },
  });
  if (result.type !== "success" || result.response.decision !== "allow") {
    throw new Problem("Access denied", 403);
  }
}

export function assertSiteAccess(
  p: Person,
  siteId: string,
  expectedKind?: "point" | "shelter",
): void {
  if (isPrivilegedRole(p.role)) return;
  if (expectedKind === "point" && p.role !== "point_manager") {
    throw new Problem("This action requires a point manager role.", 403);
  }
  if (expectedKind === "shelter" && p.role !== "shelter_staff") {
    throw new Problem("This action requires a shelter staff role.", 403);
  }
  if (p.role !== "point_manager" && p.role !== "shelter_staff") {
    throw new Problem("This action requires a different role or site.", 403);
  }
  if (!siteId || !userSiteIds(p).includes(siteId)) {
    throw new Problem("You are not assigned to this site.", 403);
  }
}

export function assertClaimOwnership(p: Person, c: Claim): void {
  if (c.scope !== p.scope) {
    throw new Problem("Outside your organization", 403);
  }
  if (isPrivilegedRole(p.role)) return;
  if (p.role === "volunteer" && c.user === p.id) return;
  throw new Problem("This is another volunteer's run.", 403);
}

export function assertTargetUserManageable(
  actor: Person,
  targetRole: Role,
  action: "update" | "status" | "role" | "invite" | "invite_status",
): void {
  if (actor.role === "admin") return;
  if (action === "role") {
    throw new Problem("Only administrators can change user roles.", 403);
  }
  if (!manageableRoles(actor.role).includes(targetRole)) {
    throw new Problem("You cannot manage accounts with this role.", 403);
  }
}

function rawStockLeft(s: State, lot: Lot): number {
  const { _stock: _ignored, ...rawLot } = lot;
  return stock(s, rawLot).left;
}

export function canViewPhoto(
  p: Person,
  s: State,
  photo: PhotoRecord,
): boolean {
  if (p.role === "system") return false;
  if (photo.scope !== p.scope || s.scope !== p.scope) return false;
  if (isPrivilegedRole(p.role)) return true;

  if (p.role === "point_manager") {
    return photo.kind === "lot" && userSiteIds(p).includes(photo.site);
  }
  if (p.role === "shelter_staff") {
    return photo.kind === "delivery" && userSiteIds(p).includes(photo.site);
  }
  if (p.role === "volunteer") {
    if (photo.kind === "delivery") {
      if (photo.claim) {
        const claim = s.claims.find(
          (c) => c.id === photo.claim && c.scope === p.scope,
        );
        return !!claim && claim.user === p.id;
      }
      return photo.owner === p.id;
    }
    if (photo.kind === "lot") {
      const ownClaimLotIds = new Set(
        s.claims
          .filter((c) => c.scope === p.scope && c.user === p.id)
          .map((c) => c.lot),
      );
      const linkedLots = s.lots.filter(
        (l) =>
          l.scope === p.scope &&
          l.site === photo.site &&
          ((photo.lot && l.id === photo.lot) || l.photo === photo.key),
      );
      return linkedLots.some((lot) => {
        if (ownClaimLotIds.has(lot.id)) return true;
        const lotSite = s.sites.find((x) => x.id === lot.site);
        return clean(lot) && isActiveSite(lotSite) && rawStockLeft(s, lot) > 0;
      });
    }
  }
  return false;
}

export function assertPhotoAccess(
  p: Person,
  s: State,
  photo: PhotoRecord,
): void {
  if (!canViewPhoto(p, s, photo)) {
    throw new Problem("Access denied", 403);
  }
}
