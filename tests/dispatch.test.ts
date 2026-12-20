import test from "node:test";
import assert from "node:assert/strict";
import { Memory, request, authorize, sweep, type Result } from "../backend/src/service";
import { seed, change, Problem, view, hash } from "../backend/src/domain";
import { audit, demand, stock, matches, type Person } from "../packages/shared";
const scope = "Delhi",
  p: Person = { scope, id: "Test", role: "admin" };
const status = (n: number) => (e: unknown) =>
  e instanceof Problem && e.status === n;
function setup() {
  let s = seed(scope);
  const m = matches(s, p.id)[0];
  const act = (op: string, params = {}, person = p) => {
    const r = change(s, person, { op, version: s.version, ...params });
    s = r.s;
    assert.deepEqual(audit(s), []);
    return r;
  };
  act("claim", { lot: m.l.id, need: m.n.id });
  const claim = s.claims[0].id;
  return { act, claim, m, state: () => s };
}
test("20 concurrent claims commit exactly once and retries preserve the receipt", async () => {
  const db = new Memory(),
    s = await db.read(scope),
    m = matches(s, p.id)[0];
  const b = { lot: m.l.id, need: m.n.id, version: 0 };
  const make = (i: number, body = b) =>
    request(db, p, "/api/claims", body, "attempt-" + i);
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      make(i).then(
        (r) => r.status,
        (e) => e.status,
      ),
    ),
  );
  assert.equal(results.filter((x) => x === 201).length, 1);
  assert.equal(results.filter((x) => x === 409).length, 19);
  const winner = results.indexOf(201);
  assert.equal((await make(winner)).status, 201);
  await assert.rejects(make(winner, { ...b, version: 1 }), status(422));
  assert.equal(stock(await db.read(scope), m.l).left, 0);
});
test("physical shortage generates a quarantined child and reopens demand", () => {
  const { act, claim, state, m } = setup();
  act("pickup", { claim, qty: 8, reason: "Damp" });
  const s = state();
  assert.equal(s.lots.at(-1)?.condition, "Needs wash");
  assert.equal(s.lots.at(-1)?.qty, 2);
  assert.equal(demand(s, m.n).incoming, 8);
  assert.ok(!matches(s, p.id).some((x) => x.l.condition === "Needs wash"));
  act("wash", { lot: s.lots.at(-1)!.id });
  assert.equal(state().lots.at(-1)?.condition, "Good");
});
test("split in transit, block stale delivery, lock out wrong PIN attempts", () => {
  const { act, claim, state, m } = setup();
  act("pickup", { claim, qty: 10 });
  act("transit", { claim });
  act("edit", { need: m.n.id, qty: 4 });
  assert.throws(() => act("deliver", { claim, pin: "2468" }), status(409));
  const target = matches(state(), p.id, state().claims[0])[0];
  act("reroute", { claim, need: target.n.id });
  assert.equal(state().claims[0].qty, 4);
  assert.equal(state().claims.at(-1)?.qty, 6);
  assert.throws(
    () => act("reroute", { claim, need: target.n.id }),
    status(409),
  );
  for (let i = 0; i < 5; i++)
    assert.ok(act("deliver", { claim, pin: "0000" }).error);
  assert.throws(() => act("deliver", { claim, pin: "2468" }), status(429));
  const { pin } = act("rotate", { need: m.n.id });
  act("deliver", { claim, pin });
  assert.throws(() => act("release", { claim }), status(409));
  act("edit", { need: m.n.id, qty: 0 });
  assert.equal(state().claims[0].surplus, 0);
  assert.equal("hash" in view(state(), p).needs[0], false);
});
test("expiry restores unpicked stock and stale replay fails", async () => {
  const db = new Memory(),
    s = await db.read(scope),
    c = s.claims.find((c) => c.status === "Reserved")!;
  c.expires = Date.now() - 1000;
  await sweep(db, scope);
  const next = await db.read(scope);
  assert.equal(next.claims.find((x) => x.id === c.id)?.status, "Expired");
  assert.equal(
    stock(
      next,
      next.lots.find((x) => x.id === c.lot)!,
    ).left,
    c.qty,
  );
  assert.throws(
    () =>
      change(next, p, { op: "pickup", claim: c.id, qty: c.qty, version: 0 }),
    status(409),
  );
});
test("Cedar and site/owner checks deny wrong tenant, role, site and volunteer", () => {
  const { state, claim, act, m } = setup();
  assert.throws(
    () => authorize({ ...p, scope: "Elsewhere" }, state(), "read"),
    status(403),
  );
  assert.throws(
    () => authorize({ ...p, role: "volunteer" }, state(), "intake"),
    status(403),
  );
  assert.throws(
    () =>
      act("edit", { need: m.n.id }, { ...p, role: "shelter_staff", site: "0" }),
    status(403),
  );
  assert.throws(
    () => act("release", { claim }, { ...p, role: "volunteer", id: "Other" }),
    status(403),
  );
});
test("capacity, reservation extension and paused intake", () => {
  const { act, claim, m, state } = setup();
  assert.throws(() => act("shift", { vehicle: "Walk" }), status(409));
  act("extend", { claim });
  assert.throws(() => act("extend", { claim }), status(409));
  act("edit", { need: m.n.id, open: false, qty: 50 });
  assert.equal(state().claims[0].surplus, 10);
  act("release", { claim });
  assert.equal(stock(state(), m.l).left, 10);
});

test("cold weather blocks new low-warmth claims while allowing reroute of picked-up surplus", () => {
  const { act, claim, state, m } = setup();
  // Create a low-warmth clean lot and matching need.
  act("intake", {
    site: "0",
    item: "Cap",
    size: "Any",
    warmth: 2,
    qty: 5,
    condition: "Good",
  });
  const lowLot = state().lots[0];
  act("need", {
    site: "3",
    item: "Cap",
    size: "Any",
    warmth: 2,
    qty: 5,
    priority: "High",
  });
  const lowNeed = state().needs[0];

  // Set freezing weather via system role.
  act(
    "weather",
    { low: 3 },
    { scope, id: "Scheduler", role: "system" },
  );

  // New claim for low-warmth lot is blocked when low <= 4.
  assert.ok(
    !matches(state(), p.id).some(
      (x) => x.l.id === lowLot.id && x.n.id === lowNeed.id,
    ),
  );
  assert.throws(
    () => act("claim", { lot: lowLot.id, need: lowNeed.id }),
    status(409),
  );

  // Meanwhile, warm up to pick up a warmth-2 surplus lot, then freeze again and verify reroute still succeeds!
  act("weather", { low: 10 }, { scope, id: "Scheduler", role: "system" });
  act("claim", { lot: lowLot.id, need: lowNeed.id });
  const surplusClaim = state().claims[0].id;
  act("pickup", { claim: surplusClaim, qty: 5 });
  act("transit", { claim: surplusClaim });
  act("need", {
    site: "4",
    item: "Cap",
    size: "Any",
    warmth: 2,
    qty: 5,
    priority: "Critical",
  });
  const altNeed = state().needs[0];
  act("need_status", { need: lowNeed.id, status: "paused" });
  act("weather", { low: 2 }, { scope, id: "Scheduler", role: "system" });

  // Rerouting an already-picked-up surplus claim ignores coldMin so blankets/caps reach a shelter.
  act("reroute", { claim: surplusClaim, need: altNeed.id });
  assert.equal(
    state().claims.find((c) => c.id === surplusClaim)?.need,
    altNeed.id,
  );
  assert.equal(
    state().claims.find((c) => c.id === surplusClaim)?.surplus,
    0,
  );
  assert.ok(claim);
  assert.ok(m);
});

test("weather rejects undefined and NaN temperatures", () => {
  const s = seed(scope);
  const sys: Person = { scope, id: "Scheduler", role: "system" };
  assert.throws(
    () => change(s, sys, { op: "weather", version: s.version }),
    status(422),
  );
  assert.throws(
    () => change(s, sys, { op: "weather", version: s.version, low: Number.NaN }),
    status(422),
  );
  assert.throws(
    () =>
      change(s, sys, {
        op: "weather",
        version: s.version,
        low: Number.POSITIVE_INFINITY,
      }),
    status(422),
  );
});

test("concurrent lot_update and claim version conflicts preserve non-negative stock and invariants", async () => {
  const db = new Memory();
  const s = await db.read(scope);
  const m = matches(s, p.id)[0];

  const [claimOutcome, updateOutcome] = await Promise.all([
    request(
      db,
      p,
      "/api/claims",
      { lot: m.l.id, need: m.n.id, version: s.version },
      "race-claim-01",
    ).then(
      (r) => r.status,
      (e) => (e instanceof Problem ? e.status : 500),
    ),
    request(
      db,
      p,
      "/api/action",
      {
        op: "lot_update",
        lot: m.l.id,
        qty: m.l.qty - 1,
        reason: "Recount race",
        version: s.version,
      },
      "race-update-01",
    ).then(
      (r) => r.status,
      (e) => (e instanceof Problem ? e.status : 500),
    ),
  ]);

  const outcomes = [claimOutcome, updateOutcome].sort();
  assert.deepEqual(outcomes, [
    claimOutcome === 201 ? 201 : 200,
    409,
  ]);
  const latest = await db.read(scope);
  const updatedLot = latest.lots.find((l) => l.id === m.l.id)!;
  assert.ok(stock(latest, updatedLot).left >= 0);
  assert.deepEqual(audit(latest), []);
});

test("replay idempotency does not leak inviteToken or pin", async () => {
  const db = new Memory();
  const s = await db.read(scope);
  const need = s.needs[0];

  const rotateBody = { op: "rotate", need: need.id, version: s.version };
  const firstRotate = (await request(
    db,
    p,
    "/api/action",
    rotateBody,
    "idem-rotate-01",
  )) as Result;
  assert.match(firstRotate.pin ?? "", /^\d{4}$/);
  const replayRotate = (await request(
    db,
    p,
    "/api/action",
    rotateBody,
    "idem-rotate-01",
  )) as Result;
  assert.equal("pin" in replayRotate, false);

  const inviteBody = {
    op: "invite_create",
    email: "replay@blanketrun.local",
    displayName: "Replay Invitee",
    role: "volunteer",
    version: firstRotate.version,
  };
  const firstInvite = (await request(
    db,
    p,
    "/api/action",
    inviteBody,
    "idem-invite-01",
  )) as Result;
  assert.ok(firstInvite.inviteToken && firstInvite.inviteToken.length >= 20);
  const replayInvite = (await request(
    db,
    p,
    "/api/action",
    inviteBody,
    "idem-invite-01",
  )) as Result;
  assert.equal("inviteToken" in replayInvite, false);
  assert.equal("tokenHash" in (replayInvite.invitation ?? {}), false);
  assert.equal(
    hash(firstInvite.inviteToken!) !== "",
    true,
  );
});
