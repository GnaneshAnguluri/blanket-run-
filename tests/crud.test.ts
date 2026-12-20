import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  Memory,
  acceptInvitationByToken,
  previewInvitationByToken,
  request,
  type Result,
} from "../backend/src/service.ts";
import { Problem, seed } from "../backend/src/domain.ts";
import {
  audit,
  demand,
  matches,
  stock,
  type Person,
} from "../packages/shared.ts";

const mutate = async (
  db: Memory,
  actor: Person,
  path: string,
  body: Record<string, unknown>,
  idemKey: string,
): Promise<Result> => (await request(db, actor, path, body, idemKey)) as Result;

const SCOPE = "orgA#cityA";
const admin: Person = { scope: SCOPE, id: "Karthik", role: "admin", siteIds: [], status: "active" };
const coordinator: Person = { scope: SCOPE, id: "Ananya", role: "coordinator", siteIds: [], status: "active" };
const vikram: Person = { scope: SCOPE, id: "Vikram", role: "point_manager", siteIds: ["0", "2"], site: "0", status: "active" };
const meera: Person = { scope: SCOPE, id: "Meera", role: "shelter_staff", siteIds: ["3", "6"], site: "3", status: "active" };
const dev: Person = { scope: SCOPE, id: "Dev", role: "volunteer", siteIds: [], status: "active" };

const isStatus = (code: number) => (err: unknown): boolean =>
  err instanceof Problem && err.status === code;

function key(prefix = "crud"): string {
  return `${prefix}-${randomUUID().slice(0, 12)}`;
}

test("Sites lifecycle: create, update, block kind change with refs, deactivate, reactivate, archive", async () => {
  const db = new Memory();
  const s0 = seed(SCOPE);
  db.boards.set(SCOPE, s0);

  // Create empty site.
  const created = await mutate(
    db,
    coordinator,
    "/api/action",
    {
      op: "site",
      version: s0.version,
      name: "Nehru Place Point",
      ward: "Kalkaji",
      kind: "point",
      lat: 28.548,
      lng: 77.251,
      address: "Block B",
      contact: "011-26000000",
    },
    key("site-c"),
  );
  assert.equal(created.status, 200);
  let s = await db.read(SCOPE);
  const newSite = s.sites.find((x) => x.name === "Nehru Place Point")!;
  assert.equal(newSite.status, "active");
  assert.equal(newSite.history?.length, 1);

  // Update metadata and kind (no lots/needs yet -> allowed).
  const updated = await mutate(
    db,
    coordinator,
    "/api/action",
    {
      op: "site_update",
      version: s.version,
      site: newSite.id,
      name: "Nehru Place Shelter",
      kind: "shelter",
      contact: "011-26000001",
      reason: "Repurposed hub",
    },
    key("site-u"),
  );
  assert.equal(updated.status, 200);
  s = await db.read(SCOPE);
  assert.equal(s.sites.find((x) => x.id === newSite.id)?.kind, "shelter");

  // Block kind change when lots or needs reference the site (site 0 has lots).
  await assert.rejects(
    request(
      db,
      admin,
      "/api/action",
      {
        op: "site_update",
        version: s.version,
        site: "0",
        kind: "shelter",
      },
      key("site-kind-blk"),
    ),
    isStatus(409),
  );

  // Block deactivate/archive on a site with active claims (site 1 has Mira's En route claim).
  await assert.rejects(
    request(
      db,
      coordinator,
      "/api/action",
      { op: "site_status", version: s.version, site: "1", status: "inactive" },
      key("site-inact-blk"),
    ),
    isStatus(409),
  );
  await assert.rejects(
    request(
      db,
      admin,
      "/api/action",
      { op: "site_status", version: s.version, site: "1", status: "archived" },
      key("site-arch-blk"),
    ),
    isStatus(409),
  );

  // Deactivate and reactivate idle site.
  const deact = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "site_status", version: s.version, site: newSite.id, status: "inactive", reason: "Maintenance" },
    key("site-deact"),
  );
  assert.equal(deact.status, 200);
  const react = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "site_status", version: deact.version, site: newSite.id, status: "active", reason: "Reopened" },
    key("site-react"),
  );
  assert.equal(react.status, 200);

  // Coordinator cannot archive; admin can archive and history is preserved.
  await assert.rejects(
    request(
      db,
      coordinator,
      "/api/action",
      { op: "site_status", version: react.version, site: newSite.id, status: "archived" },
      key("site-arch-coord"),
    ),
    isStatus(403),
  );
  const arch = await mutate(
    db,
    admin,
    "/api/action",
    { op: "site_status", version: react.version, site: newSite.id, status: "archived", reason: "Season ended" },
    key("site-arch-adm"),
  );
  assert.equal(arch.status, 200);

  // Coordinator cannot restore archived site.
  await assert.rejects(
    request(
      db,
      coordinator,
      "/api/action",
      { op: "site_status", version: arch.version, site: newSite.id, status: "active" },
      key("site-restore-coord"),
    ),
    isStatus(403),
  );

  s = await db.read(SCOPE);
  const finalSite = s.sites.find((x) => x.id === newSite.id)!;
  assert.equal(finalSite.status, "archived");
  assert.equal(finalSite.history?.length, 5);
  assert.deepEqual(audit(s), []);
});

test("Lots lifecycle: intake with attribution/photo, update guards & history, wash, archive", async () => {
  const db = new Memory();
  const s0 = seed(SCOPE);
  db.boards.set(SCOPE, s0);

  const intake = await mutate(
    db,
    vikram,
    "/api/action",
    {
      op: "intake",
      version: s0.version,
      site: "0",
      item: "Blanket",
      size: "L",
      warmth: 5,
      qty: 10,
      condition: "Good",
      source: "IIT Delhi Winter Drive",
      notes: "Wrapped in waterproof bags",
      photo: "clean/orgA/cityA/0/Vikram/intake1.jpg",
      photoId: "PH-INT-1",
      photoKey: "clean/orgA/cityA/0/Vikram/intake1.jpg",
    },
    key("lot-in"),
  );
  assert.equal(intake.status, 200);
  let s = await db.read(SCOPE);
  const lot = s.lots.find((l) => l.source === "IIT Delhi Winter Drive")!;
  assert.equal(lot.notes, "Wrapped in waterproof bags");
  assert.ok(s.photos.some((ph) => ph.id === "PH-INT-1" && ph.lot === lot.id));

  // lot_update requires reason.
  await assert.rejects(
    request(
      db,
      vikram,
      "/api/action",
      { op: "lot_update", version: s.version, lot: lot.id, qty: 12 },
      key("lot-noreason"),
    ),
    isStatus(422),
  );

  // Claim 10 units on a matching need so used > 0 and incoming > 0.
  s.needs.push({
    id: "N-LOT-TEST",
    scope: SCOPE,
    site: "3",
    item: "Blanket",
    size: "L",
    warmth: 3,
    qty: 10,
    priority: "High",
    open: true,
    status: "open",
    history: [],
  });
  const claimed = await mutate(
    db,
    dev,
    "/api/claims",
    { op: "claim", version: s.version, lot: lot.id, need: "N-LOT-TEST" },
    key("lot-claim"),
  );
  assert.equal(claimed.status, 201);
  s = await db.read(SCOPE);
  assert.equal(stock(s, lot).incoming, 10);

  // Block qty < used.
  await assert.rejects(
    request(
      db,
      vikram,
      "/api/action",
      { op: "lot_update", version: s.version, lot: lot.id, qty: 5, reason: "Lower count" },
      key("lot-ltused"),
    ),
    isStatus(409),
  );

  // Block non-clean condition when incoming > 0.
  await assert.rejects(
    request(
      db,
      vikram,
      "/api/action",
      { op: "lot_update", version: s.version, lot: lot.id, condition: "Needs wash", reason: "Wet" },
      key("lot-nonclean"),
    ),
    isStatus(409),
  );

  // Block archiving while active claims exist.
  await assert.rejects(
    request(
      db,
      vikram,
      "/api/action",
      { op: "lot_archive", version: s.version, lot: lot.id, reason: "Close lot" },
      key("lot-arch-act"),
    ),
    isStatus(409),
  );

  // Valid update records before/after/reason history.
  const upd = await mutate(
    db,
    vikram,
    "/api/action",
    { op: "lot_update", version: s.version, lot: lot.id, qty: 14, notes: "Extra 4 found", reason: "Recount" },
    key("lot-upd"),
  );
  assert.equal(upd.status, 200);
  s = await db.read(SCOPE);
  const updatedLot = s.lots.find((l) => l.id === lot.id)!;
  const lastHist = updatedLot.history?.at(-1)!;
  assert.equal(lastHist.reason, "Recount");
  assert.equal(lastHist.before?.qty, 10);
  assert.equal(lastHist.after?.qty, 14);

  // Release claim so we can test condition -> Needs wash -> wash -> archive.
  const claim = s.claims.find((c) => c.lot === lot.id)!;
  const rel = await mutate(
    db,
    dev,
    "/api/action",
    { op: "release", version: s.version, claim: claim.id },
    key("lot-rel"),
  );
  assert.equal(rel.status, 200);

  const damp = await mutate(
    db,
    vikram,
    "/api/action",
    { op: "lot_update", version: rel.version, lot: lot.id, condition: "Needs wash", reason: "Rain leak" },
    key("lot-damp"),
  );
  const washed = await mutate(
    db,
    vikram,
    "/api/action",
    { op: "wash", version: damp.version, lot: lot.id, reason: "Cleaned and dried" },
    key("lot-wash"),
  );
  assert.equal(washed.status, 200);

  // lot_archive requires reason.
  await assert.rejects(
    request(
      db,
      vikram,
      "/api/action",
      { op: "lot_archive", version: washed.version, lot: lot.id },
      key("lot-arch-nr"),
    ),
    isStatus(422),
  );

  // Archive removes lot from matching while preserving history.
  const arch = await mutate(
    db,
    vikram,
    "/api/action",
    { op: "lot_archive", version: washed.version, lot: lot.id, reason: "End of drive" },
    key("lot-arch"),
  );
  assert.equal(arch.status, 200);
  s = await db.read(SCOPE);
  const archivedLot = s.lots.find((l) => l.id === lot.id)!;
  assert.equal(archivedLot.status, "archived");
  assert.ok((archivedLot.history?.length ?? 0) >= 5);
  assert.ok(!matches(s, dev.id).some((m) => m.l.id === lot.id));
  assert.deepEqual(audit(s), []);
});

test("Needs lifecycle: create, edit preserves status, pause, cancel creates surplus, reopen rules, rotate hides PIN", async () => {
  const db = new Memory();
  const s0 = seed(SCOPE);
  db.boards.set(SCOPE, s0);

  const created = await mutate(
    db,
    meera,
    "/api/action",
    {
      op: "need",
      version: s0.version,
      site: "3",
      item: "Blanket",
      size: "Any",
      warmth: 3,
      qty: 10,
      priority: "Critical",
      notes: "Night influx",
    },
    key("nd-c"),
  );
  assert.equal(created.status, 200);
  assert.match(created.pin ?? "", /^\d{4}$/);

  let s = await db.read(SCOPE);
  const need = s.needs.find((n) => n.notes === "Night influx")!;

  // Pause need, then edit qty WITHOUT specifying open -> status must remain paused!
  const paused = await mutate(
    db,
    meera,
    "/api/action",
    { op: "need_status", version: s.version, need: need.id, status: "paused", reason: "Counting" },
    key("nd-pause"),
  );
  const editedPaused = await mutate(
    db,
    meera,
    "/api/action",
    { op: "edit", version: paused.version, need: need.id, qty: 12 },
    key("nd-edit-p"),
  );
  assert.equal(editedPaused.status, 200);
  s = await db.read(SCOPE);
  const afterEdit = s.needs.find((n) => n.id === need.id)!;
  assert.equal(afterEdit.status, "paused");
  assert.equal(afterEdit.open, false);
  assert.equal(afterEdit.qty, 12);

  // Reopen, claim 10 units, then cancel (reason required) -> creates surplus without erasing claim.
  const reopened = await mutate(
    db,
    meera,
    "/api/action",
    { op: "need_status", version: s.version, need: need.id, status: "open" },
    key("nd-reopen"),
  );
  s = await db.read(SCOPE);
  const match = matches(s, dev.id).find((m) => m.n.id === need.id)!;
  const claimed = await mutate(
    db,
    dev,
    "/api/claims",
    { op: "claim", version: reopened.version, lot: match.l.id, need: need.id },
    key("nd-claim"),
  );
  assert.equal(claimed.status, 201);

  await assert.rejects(
    request(
      db,
      meera,
      "/api/action",
      { op: "need_status", version: claimed.version, need: need.id, status: "cancelled" },
      key("nd-cancel-nr"),
    ),
    isStatus(422),
  );
  const cancelled = await mutate(
    db,
    meera,
    "/api/action",
    {
      op: "need_status",
      version: claimed.version,
      need: need.id,
      status: "cancelled",
      reason: "Shelter temporarily closed",
    },
    key("nd-cancel"),
  );
  assert.equal(cancelled.status, 200);

  s = await db.read(SCOPE);
  const activeClaim = s.claims.find((c) => c.need === need.id)!;
  assert.equal(activeClaim.status, "Reserved");
  assert.equal(activeClaim.surplus, activeClaim.qty);
  assert.equal(demand(s, s.needs.find((n) => n.id === need.id)!).extra, activeClaim.qty);

  // shelter_staff cannot reopen cancelled need or edit it; coordinator can reopen.
  await assert.rejects(
    request(
      db,
      meera,
      "/api/action",
      { op: "need_status", version: s.version, need: need.id, status: "open" },
      key("nd-sh-reopen"),
    ),
    isStatus(403),
  );
  await assert.rejects(
    request(
      db,
      meera,
      "/api/action",
      { op: "edit", version: s.version, need: need.id, qty: 20 },
      key("nd-sh-edit"),
    ),
    isStatus(409),
  );
  const coordReopen = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "need_status", version: s.version, need: need.id, status: "open", reason: "Reopened after check" },
    key("nd-co-reopen"),
  );
  assert.equal(coordReopen.status, 200);

  // rotate returns new PIN once, never logs PIN in history or events, and receipt replay omits PIN.
  const rotKey = key("nd-rot");
  const rot = await mutate(
    db,
    meera,
    "/api/action",
    { op: "rotate", version: coordReopen.version, need: need.id, reason: "Shift change" },
    rotKey,
  );
  assert.match(rot.pin ?? "", /^\d{4}$/);
  const replay = await mutate(
    db,
    meera,
    "/api/action",
    { op: "rotate", version: coordReopen.version, need: need.id, reason: "Shift change" },
    rotKey,
  );
  assert.equal("pin" in replay, false);

  s = await db.read(SCOPE);
  const rotatedNeed = s.needs.find((n) => n.id === need.id)!;
  const serializedHistory = JSON.stringify(rotatedNeed.history ?? []);
  const serializedEvents = JSON.stringify(s.events.slice(0, 5));
  assert.equal(serializedHistory.includes(rot.pin!), false);
  assert.equal(serializedEvents.includes(rot.pin!), false);
  assert.deepEqual(audit(s), []);
});

test("Profile update updates displayName/phone/notes, syncs UserRecord, and never alters role/siteIds/status", async () => {
  const db = new Memory();
  const s0 = seed(SCOPE);
  db.boards.set(SCOPE, s0);

  const res = await mutate(
    db,
    vikram,
    "/api/action",
    {
      op: "profile_update",
      version: s0.version,
      displayName: "Vikram Singh",
      phone: "+91-9811111111",
      notes: "Morning shift lead",
      role: "admin",
      siteIds: ["1", "3"],
      status: "revoked",
    },
    key("prof-u"),
  );
  assert.equal(res.status, 200);

  const s = await db.read(SCOPE);
  const prof = s.profiles.find((p) => p.id === "Vikram")!;
  const usr = s.users.find((u) => u.id === "Vikram")!;
  assert.equal(prof.displayName, "Vikram Singh");
  assert.equal(prof.phone, "+91-9811111111");
  assert.equal(prof.notes, "Morning shift lead");
  assert.equal(usr.displayName, "Vikram Singh");
  assert.equal(usr.phone, "+91-9811111111");
  assert.equal(usr.role, "point_manager");
  assert.deepEqual(usr.siteIds, ["0", "2"]);
  assert.equal(usr.status, "active");
  assert.deepEqual(audit(s), []);
});

test("Users and invitations lifecycle: token hashing, preview privacy, approval gate, expiry, accept once, site kind validation", async () => {
  const db = new Memory();
  const s0 = seed(SCOPE);
  db.boards.set(SCOPE, s0);

  // Coordinator creates staff invite -> starts pending, cannot be accepted before admin approves.
  const staffInvKey = key("inv-staff");
  const staffInvBody = {
    op: "invite_create",
    version: s0.version,
    email: "priya@blanketrun.local",
    displayName: "Priya",
    role: "point_manager",
    siteIds: ["0", "2"],
    expiresInHours: 48,
  };
  const staffInv = await mutate(db, coordinator, "/api/action", staffInvBody, staffInvKey);
  assert.equal(staffInv.status, 200);
  assert.ok(staffInv.inviteToken && staffInv.inviteToken.length >= 20);
  assert.equal(staffInv.invitation?.status, "pending");
  assert.equal("tokenHash" in staffInv.invitation!, false);

  // Replaying idempotency key does NOT leak inviteToken again.
  const replayInv = await mutate(db, coordinator, "/api/action", staffInvBody, staffInvKey);
  assert.equal("inviteToken" in replayInv, false);

  // GET /api/users never leaks plaintext token or non-empty tokenHash.
  const listed = await request(db, admin, "/api/users");
  assert.ok("invitations" in listed);
  const serializedUsers = JSON.stringify(listed);
  assert.equal(serializedUsers.includes(staffInv.inviteToken!), false);
  assert.ok(listed.invitations.every((inv) => !inv.tokenHash));

  // previewInvitationByToken exposes non-PII summary only.
  const preview = await previewInvitationByToken(db, staffInv.inviteToken!);
  assert.deepEqual(preview, {
    scope: SCOPE,
    role: "point_manager",
    status: "pending",
    expiresAt: staffInv.invitation!.expiresAt,
    siteCount: 2,
  });
  assert.equal("email" in preview, false);
  assert.equal("displayName" in preview, false);

  // Pending invite cannot be accepted.
  await assert.rejects(
    acceptInvitationByToken(db, { token: staffInv.inviteToken!, username: "priya_pm" }),
    isStatus(409),
  );

  // Admin approves, then Priya accepts with exact role & siteIds; reuse rejected.
  const approved = await mutate(
    db,
    admin,
    "/api/action",
    {
      op: "invite_status",
      version: staffInv.version,
      invitationId: staffInv.invitation!.id,
      inviteAction: "approve",
    },
    key("inv-app"),
  );
  assert.equal(approved.invitation?.status, "approved");

  const accepted = await acceptInvitationByToken(db, {
    token: staffInv.inviteToken!,
    username: "priya_pm",
    displayName: "Priya Sharma",
  });
  assert.equal(accepted.user.id, "priya_pm");
  assert.equal(accepted.user.role, "point_manager");
  assert.deepEqual(accepted.user.siteIds, ["0", "2"]);
  assert.equal(accepted.user.status, "active");
  assert.equal(accepted.invitation.status, "accepted");
  assert.equal("tokenHash" in accepted.invitation, false);

  await assert.rejects(
    acceptInvitationByToken(db, { token: staffInv.inviteToken!, username: "priya_again" }),
    isStatus(409),
  );

  // Reject, revoke, and expired invites cannot be accepted.
  let v = (await db.read(SCOPE)).version;
  const volInv1 = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "invite_create", version: v, email: "v1@blanketrun.local", displayName: "V1", role: "volunteer" },
    key("inv-v1"),
  );
  const rejected = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "invite_status", version: volInv1.version, invitationId: volInv1.invitation!.id, inviteAction: "reject" },
    key("inv-rej"),
  );
  assert.equal(rejected.invitation?.status, "rejected");
  await assert.rejects(
    acceptInvitationByToken(db, { token: volInv1.inviteToken!, username: "user_v1" }),
    isStatus(409),
  );

  const volInv2 = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "invite_create", version: rejected.version, email: "v2@blanketrun.local", displayName: "V2", role: "volunteer" },
    key("inv-v2"),
  );
  const revoked = await mutate(
    db,
    coordinator,
    "/api/action",
    { op: "invite_status", version: volInv2.version, invitationId: volInv2.invitation!.id, inviteAction: "revoke" },
    key("inv-rev"),
  );
  assert.equal(revoked.invitation?.status, "revoked");
  await assert.rejects(
    acceptInvitationByToken(db, { token: volInv2.inviteToken!, username: "user_v2" }),
    isStatus(409),
  );

  const expInv = await mutate(
    db,
    admin,
    "/api/action",
    {
      op: "invite_create",
      version: revoked.version,
      email: "exp@blanketrun.local",
      displayName: "Exp",
      role: "volunteer",
      expiresInHours: 1,
    },
    key("inv-exp"),
  );
  const future = Date.now() + 2 * 3600_000;
  assert.equal((await previewInvitationByToken(db, expInv.inviteToken!, future)).status, "expired");
  await assert.rejects(
    acceptInvitationByToken(db, { token: expInv.inviteToken!, username: "user_exp" }, future),
    isStatus(409),
  );

  // user_update rejects wrong site kind for role, accepts valid kind.
  await assert.rejects(
    request(
      db,
      admin,
      "/api/action",
      { op: "user_update", version: expInv.version, userId: "priya_pm", siteIds: ["3"] },
      key("usr-bad-kind"),
    ),
    isStatus(422),
  );
  const uUpd = await mutate(
    db,
    admin,
    "/api/action",
    { op: "user_update", version: expInv.version, userId: "priya_pm", siteIds: ["1", "2"] },
    key("usr-ok-kind"),
  );
  assert.deepEqual(uUpd.user?.siteIds, ["1", "2"]);

  // user_role promotes priya_pm -> coordinator and clears siteIds.
  const uRole = await mutate(
    db,
    admin,
    "/api/action",
    { op: "user_role", version: uUpd.version, userId: "priya_pm", role: "coordinator" },
    key("usr-role"),
  );
  assert.equal(uRole.user?.role, "coordinator");
  assert.deepEqual(uRole.user?.siteIds, []);

  // user_status suspend -> reactivate -> revoke.
  const susp = await mutate(
    db,
    admin,
    "/api/action",
    { op: "user_status", version: uRole.version, userId: "priya_pm", status: "suspended", reason: "Leave" },
    key("usr-susp"),
  );
  assert.equal(susp.user?.status, "suspended");
  const react = await mutate(
    db,
    admin,
    "/api/action",
    { op: "user_status", version: susp.version, userId: "priya_pm", status: "active", reason: "Returned" },
    key("usr-react"),
  );
  assert.equal(react.user?.status, "active");
  const rev = await mutate(
    db,
    admin,
    "/api/action",
    { op: "user_status", version: react.version, userId: "priya_pm", status: "revoked", reason: "Offboarded" },
    key("usr-rev"),
  );
  assert.equal(rev.user?.status, "revoked");

  assert.deepEqual(audit(await db.read(SCOPE)), []);
});
