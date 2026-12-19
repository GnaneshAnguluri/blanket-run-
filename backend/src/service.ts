import { isAuthorized } from "@cedar-policy/cedar-wasm/nodejs";
import { type State, type Person, audit, matches } from "../../packages/shared";
import { Problem, change, view, hash, seed } from "./domain";
export type Result = {
  status: number;
  message: string;
  pin?: string;
  version?: number;
};
export type Receipt = { digest: string; result: Result };
export interface DB {
  read(scope: string): Promise<State>;
  receipt(scope: string, key: string): Promise<Receipt | undefined>;
  write(old: State, next: State, key: string, r: Receipt): Promise<void>;
}
export function authorize(p: Person, s: State, op: string) {
  const result = isAuthorized({
    principal: { type: "User", id: p.id },
    action: { type: "Action", id: op },
    resource: { type: "Board", id: s.scope },
    entities: [],
    policies: {
      staticPolicies: `
 permit(principal,action,resource) when {context.scope == context.target && (
 ["admin","coordinator"].contains(context.role) ||
 action == Action::"read" ||
 (context.role == "volunteer" && ["shift","claim","pickup","transit","release","extend","deliver","ack","reroute"].contains(context.operation)) ||
 (context.role == "shelter_staff" && ["need","edit","rotate"].contains(context.operation)) ||
 (context.role == "point_manager" && ["intake","wash"].contains(context.operation))
 )};`,
    },
    context: { role: p.role, scope: p.scope, target: s.scope, operation: op },
  });
  if (result.type !== "success" || result.response.decision !== "allow")
    throw new Problem("Access denied", 403);
}
export async function request(
  db: DB,
  p: Person,
  path: string,
  body?: Record<string, unknown>,
  key = "",
) {
  let s = await db.read(p.scope);
  if (!body) {
    authorize(p, s, "read");
    const data = view(s, p);
    if (path === "/api/audit/verify") return { status: 200, errors: audit(s) };
    if (path === "/api/matches")
      return { status: 200, items: matches(data, p.id) };
    return { status: 200, state: data, person: p };
  }
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(key))
    throw new Problem("Idempotency key required", 422);
  const op = path === "/api/claims" ? "claim" : String(body.op);
  if (["expire", "weather"].includes(op) && p.role !== "system")
    throw new Problem("Scheduled service only", 403);
  if (p.role !== "system") authorize(p, s, op);
  const k = hash(p.id + ":" + key),
    digest = hash(JSON.stringify([path, body]));
  function replay(r: Receipt) {
    if (r.digest !== digest)
      throw new Problem("Key already used for another action", 422);
    return r.result;
  }
  const saved = await db.receipt(p.scope, k);
  if (saved) return replay(saved);
  const { s: next, pin, error } = change(s, p, { ...body, op });
  const result = {
    status: error ? 403 : op === "claim" ? 201 : 200,
    message: error || "Saved",
    version: next.version,
  };
  try {
    await db.write(s, next, k, { digest, result });
  } catch (e) {
    const r = await db.receipt(p.scope, k);
    if (r) return replay(r);
    throw e;
  }
  return { ...result, pin };
}
export class Memory implements DB {
  boards = new Map<string, State>();
  keys = new Map<string, Receipt>();
  async read(scope: string) {
    if (!this.boards.has(scope)) this.boards.set(scope, seed(scope));
    return this.boards.get(scope)!;
  }
  async receipt(scope: string, k: string) {
    return this.keys.get(scope + k);
  }
  async write(old: State, next: State, k: string, r: Receipt) {
    if (this.boards.get(old.scope)?.version !== old.version)
      throw new Problem(
        "Another volunteer updated the board. Review and retry.",
      );
    this.boards.set(old.scope, next);
    this.keys.set(old.scope + k, r);
  }
}
export async function sweep(db: DB, scope: string) {
  const s = await db.read(scope);
  if (s.claims.some((c) => c.status === "Reserved" && c.expires <= Date.now()))
    await request(
      db,
      { id: "Scheduler", role: "system", scope },
      "/api/action",
      { op: "expire", version: s.version },
      crypto.randomUUID(),
    );
}
