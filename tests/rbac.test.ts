import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  Memory,
  request,
  authorize,
  type DB,
  type Result,
} from "../backend/src/service.ts";
import {
  assertClaimOwnership,
  assertSiteAccess,
  assertTargetUserManageable,
  parseCognitoGroups,
  resolvePrincipalFromJwt,
} from "../backend/src/auth.ts";
import { Problem, change, hash, seed } from "../backend/src/domain.ts";
import {
  audit,
  matches,
  stock,
  type Person,
  type PhotoRecord,
  type Role,
  type State,
} from "../packages/shared.ts";

const SCOPE_A = "orgA#cityA";
const SCOPE_B = "orgB#cityB";

const isStatus = (code: number) => (err: unknown): boolean =>
  err instanceof Problem && err.status === code;

function key(prefix = "rbac"): string {
  return `${prefix}-${randomUUID().slice(0, 12)}`;
}

function makeSeededActors(scope = SCOPE_A): Record<Role | "system", Person> {
  return {
    admin: { scope, id: "Karthik", role: "admin", siteIds: [], status: "active" },
    coordinator: { scope, id: "Ananya", role: "coordinator", siteIds: [], status: "active" },
    point_manager: {
      scope,
      id: "Vikram",
      role: "point_manager",
      siteIds: ["0", "2"],
      site: "0",
      status: "active",
    },
    shelter_staff: {
      scope,
      id: "Meera",
      role: "shelter_staff",
      siteIds: ["3", "6"],
      site: "3",
      status: "active",
    },
    volunteer: { scope, id: "Dev", role: "volunteer", siteIds: [], status: "active" },
    system: { scope, id: "Scheduler", role: "system", siteIds: [], status: "active" },
  };
}

function prepareRichBoard(scope = SCOPE_A): {
  db: Memory;
  actors: Record<Role | "system", Person>;
  idlePointSiteId: string;
  idleShelterSiteId: string;
  washLotId: string;
  unclaimedCleanLotId: string;
  openNeedId: string;
  pendingInviteId: string;
  volunteerInviteId: string;
  secondAdminId: string;
  deliveryPhotoKey: string;
  lotPhotoKey: string;
} {
  const db = new Memory();
  const s = seed(scope);
  const now = Date.now();

  // Add idle point & shelter sites without active claims so site_status tests are independent.
  const idlePointSiteId = "PT-IDLE";
  const idleShelterSiteId = "SH-IDLE";
  s.sites.push(
    {
      id: idlePointSiteId,
      scope,
      name: "Idle Point",
      ward: "Ward X",
      lat: 28.55,
      lng: 77.22,
      kind: "point",
      status: "active",
      history: [],
    },
    {
      id: idleShelterSiteId,
      scope,
      name: "Idle Shelter",
      ward: "Ward Y",
      lat: 28.56,
      lng: 77.23,
      kind: "shelter",
      status: "active",
      history: [],
    },
  );

  // Add a clean unclaimed lot at site 0 (Vikram) and an open need at site 3 (Meera).
  const unclaimedCleanLotId = "LOT-VIK-01";
  const washLotId = "LOT-WASH-01";
  const lotPhotoKey = `clean/orgA/cityA/0/Vikram/photo1.jpg`;
  const deliveryPhotoKey = `clean/orgA/cityA/3/Mira/deliv1.jpg`;
  s.lots.push(
    {
      id: unclaimedCleanLotId,
      scope,
      site: "0",
      item: "Blanket",
      size: "Any",
      warmth: 5,
      qty: 10,
      condition: "Good",
      status: "active",
      photo: lotPhotoKey,
      history: [],
    },
    {
      id: washLotId,
      scope,
      site: "2",
      item: "Jacket",
      size: "Any",
      warmth: 4,
      qty: 5,
      condition: "Needs wash",
      status: "active",
      history: [],
    },
  );
  const openNeedId = "N-MEERA-1";
  s.needs.push({
    id: openNeedId,
    scope,
    site: "3",
    item: "Blanket",
    size: "Any",
    warmth: 3,
    qty: 10,
    priority: "High",
    open: true,
    status: "open",
    hash: hash(openNeedId + "2468"),
    attempts: 2,
    lock: 0,
    history: [],
  });

  // Add a phone number on Dev's profile to verify projection leakage guards.
  const devProfile = s.profiles.find((x) => x.id === "Dev");
  if (devProfile) {
    devProfile.phone = "9876543210";
    devProfile.notes = "Private volunteer note";
  }

  // Add a second active admin so admin-specific checks can target another admin without last-admin error.
  const secondAdminId = "AdminTwo";
  s.users.push({
    id: secondAdminId,
    scope,
    email: "admin2@blanketrun.local",
    displayName: "Admin Two",
    role: "admin",
    siteIds: [],
    status: "active",
    createdAt: now,
    updatedAt: now,
    history: [],
  });

  // Add invitations: one pending staff invite (created by Ananya), one approved volunteer invite (created by Ananya).
  const pendingInviteId = "INV-PEND";
  const volunteerInviteId = "INV-VOL";
  s.invitations.push(
    {
      id: pendingInviteId,
      scope,
      email: "newpm@blanketrun.local",
      displayName: "New PM",
      role: "point_manager",
      siteIds: ["0"],
      status: "pending",
      tokenHash: hash("secret-token-pending-0001"),
      createdAt: now,
      expiresAt: now + 3600_000,
      createdBy: "Ananya",
    },
    {
      id: volunteerInviteId,
      scope,
      email: "newvol@blanketrun.local",
      displayName: "New Vol",
      role: "volunteer",
      siteIds: [],
      status: "approved",
      tokenHash: hash("secret-token-volunteer-0001"),
      createdAt: now,
      expiresAt: now + 3600_000,
      createdBy: "Ananya",
    },
  );

  // Add photos for photo leakage / cross-tenant checks.
  const photos: PhotoRecord[] = [
    {
      id: "PH-LOT-0",
      scope,
      key: lotPhotoKey,
      kind: "lot",
      site: "0",
      owner: "Vikram",
      lot: unclaimedCleanLotId,
      created: now,
    },
    {
      id: "PH-LOT-1",
      scope,
      key: "clean/orgA/cityA/1/OtherPM/photo2.jpg",
      kind: "lot",
      site: "1",
      owner: "OtherPM",
      lot: s.lots[1].id,
      created: now,
    },
    {
      id: "PH-DEL-3",
      scope,
      key: deliveryPhotoKey,
      kind: "delivery",
      site: "3",
      owner: "Mira",
      claim: s.claims.find((c) => c.user === "Mira")?.id,
      created: now,
    },
    {
      id: "PH-DEL-4",
      scope,
      key: "clean/orgA/cityA/4/Ria/deliv2.jpg",
      kind: "delivery",
      site: "4",
      owner: "Ria",
      claim: s.claims.find((c) => c.user === "Ria")?.id,
      created: now,
    },
  ];
  s.photos.push(...photos);

  // Add an ops event and a security event so visibility checks verify non-admins cannot see them.
  s.events.push(
    { id: "EV-OPS", time: now, user: "Karthik", category: "ops", detail: "seed ops" },
    { id: "EV-SEC", time: now, user: "Karthik", category: "security", detail: "seed sec" },
  );

  db.boards.set(scope, s);
  return {
    db,
    actors: makeSeededActors(scope),
    idlePointSiteId,
    idleShelterSiteId,
    washLotId,
    unclaimedCleanLotId,
    openNeedId,
    pendingInviteId,
    volunteerInviteId,
    secondAdminId,
    deliveryPhotoKey,
    lotPhotoKey,
  };
}

type ActorKey = "bad_tenant" | "volunteer" | "shelter_staff" | "point_manager" | "coordinator" | "admin" | "system";

function actorFor(actors: Record<Role | "system", Person>, who: ActorKey): Person {
  if (who === "bad_tenant") {
    return { scope: SCOPE_B, id: "ForeignAdmin", role: "admin", siteIds: [], status: "active" };
  }
  return actors[who];
}

const ALL_ACTORS: ActorKey[] = [
  "bad_tenant",
  "volunteer",
  "shelter_staff",
  "point_manager",
  "coordinator",
  "admin",
  "system",
];

function expectAllowMap(allowed: ActorKey[]): Record<ActorKey, boolean> {
  const out = {} as Record<ActorKey, boolean>;
  for (const a of ALL_ACTORS) out[a] = allowed.includes(a);
  return out;
}

test("Role x API read matrix enforces access control for all actors", async () => {
  const cases: Array<{
    name: string;
    path: string;
    allow: Record<ActorKey, boolean>;
  }> = [
    {
      name: "GET /api/dashboard",
      path: "/api/dashboard",
      allow: expectAllowMap(["volunteer", "shelter_staff", "point_manager", "coordinator", "admin"]),
    },
    {
      name: "GET /api/sites",
      path: "/api/sites",
      allow: expectAllowMap(["volunteer", "shelter_staff", "point_manager", "coordinator", "admin"]),
    },
    {
      name: "GET /api/matches",
      path: "/api/matches",
      allow: expectAllowMap(["volunteer", "coordinator", "admin"]),
    },
    {
      name: "GET /api/users",
      path: "/api/users",
      allow: expectAllowMap(["coordinator", "admin"]),
    },
    {
      name: "GET /api/audit/verify",
      path: "/api/audit/verify",
      allow: expectAllowMap(["admin"]),
    },
  ];

  for (const c of cases) {
    for (const who of ALL_ACTORS) {
      const env = prepareRichBoard();
      const targetBoardScope = who === "bad_tenant" ? SCOPE_A : SCOPE_A;
      const actor = actorFor(env.actors, who);
      // Cross-tenant test checks bad_tenant reading SCOPE_A via authorize directly,
      // and also ensures request() never exposes SCOPE_A data to bad_tenant.
      if (who === "bad_tenant") {
        const stateA = await env.db.read(targetBoardScope);
        const readOp =
          c.path === "/api/audit/verify"
            ? "audit_verify"
            : c.path === "/api/users"
              ? "users_read"
              : c.path === "/api/matches"
                ? "matches"
                : "read";
        assert.throws(
          () => authorize(actor, stateA, readOp),
          isStatus(403),
          `${c.name} should deny ${who} against ${targetBoardScope}`,
        );
        continue;
      }
      if (c.allow[who]) {
        const res = await request(env.db, actor, c.path);
        assert.equal(res.status, 200, `${c.name} should allow ${who}`);
      } else {
        await assert.rejects(
          request(env.db, actor, c.path),
          isStatus(403),
          `${c.name} should deny ${who}`,
        );
      }
    }
  }
});

test("Role x API mutation matrix enforces RBAC for all operations", async () => {
  type MutationCase = {
    name: string;
    path?: string;
    allow: ActorKey[];
    buildBody: (env: ReturnType<typeof prepareRichBoard>, s: State, who: ActorKey) => Record<string, unknown>;
    prepareState?: (env: ReturnType<typeof prepareRichBoard>, s: State, who: ActorKey) => void;
    expectedStatus?: number;
  };

  const cases: MutationCase[] = [
    {
      name: "site (create)",
      allow: ["coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "site",
        version: s.version,
        name: "New Point",
        ward: "Saket",
        kind: "point",
        lat: 28.5,
        lng: 77.2,
      }),
    },
    {
      name: "site_update",
      allow: ["coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "site_update",
        version: s.version,
        site: e.idlePointSiteId,
        name: "Renamed Point",
      }),
    },
    {
      name: "site_status (inactive)",
      allow: ["coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "site_status",
        version: s.version,
        site: e.idlePointSiteId,
        status: "inactive",
      }),
    },
    {
      name: "site_status (active)",
      allow: ["coordinator", "admin"],
      prepareState: (e, s) => {
        s.sites.find((x) => x.id === e.idlePointSiteId)!.status = "inactive";
      },
      buildBody: (e, s) => ({
        op: "site_status",
        version: s.version,
        site: e.idlePointSiteId,
        status: "active",
      }),
    },
    {
      name: "site_status (archived)",
      allow: ["admin"],
      buildBody: (e, s) => ({
        op: "site_status",
        version: s.version,
        site: e.idlePointSiteId,
        status: "archived",
      }),
    },
    {
      name: "intake (assigned point 0)",
      allow: ["point_manager", "coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "intake",
        version: s.version,
        site: "0",
        item: "Blanket",
        qty: 5,
        warmth: 4,
        condition: "Good",
      }),
    },
    {
      name: "lot_update (assigned point 0)",
      allow: ["point_manager", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "lot_update",
        version: s.version,
        lot: e.unclaimedCleanLotId,
        qty: 12,
        reason: "Recount",
      }),
    },
    {
      name: "wash (assigned point 2)",
      allow: ["point_manager", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "wash",
        version: s.version,
        lot: e.washLotId,
      }),
    },
    {
      name: "lot_archive (assigned point 0)",
      allow: ["point_manager", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "lot_archive",
        version: s.version,
        lot: e.unclaimedCleanLotId,
        reason: "Damaged in storage",
      }),
    },
    {
      name: "need (assigned shelter 3)",
      allow: ["shelter_staff", "coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "need",
        version: s.version,
        site: "3",
        item: "Jacket",
        qty: 5,
        warmth: 4,
        priority: "High",
      }),
    },
    {
      name: "edit (assigned shelter 3)",
      allow: ["shelter_staff", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "edit",
        version: s.version,
        need: e.openNeedId,
        qty: 15,
      }),
    },
    {
      name: "need_status (assigned shelter 3)",
      allow: ["shelter_staff", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "need_status",
        version: s.version,
        need: e.openNeedId,
        status: "paused",
      }),
    },
    {
      name: "rotate (assigned shelter 3)",
      allow: ["shelter_staff", "coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "rotate",
        version: s.version,
        need: e.openNeedId,
      }),
    },
    {
      name: "shift",
      allow: ["volunteer", "coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "shift",
        version: s.version,
        vehicle: "Van",
      }),
    },
    {
      name: "claim",
      path: "/api/claims",
      allow: ["volunteer", "coordinator", "admin"],
      expectedStatus: 201,
      buildBody: (_e, s, who) => {
        const m = matches(s, who === "volunteer" ? "Dev" : who === "coordinator" ? "Ananya" : "Karthik")[0];
        return { op: "claim", version: s.version, lot: m.l.id, need: m.n.id };
      },
    },
    {
      name: "pickup (own reserved claim)",
      allow: ["volunteer", "coordinator", "admin"],
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!;
        return { op: "pickup", version: s.version, claim: c.id, qty: c.qty };
      },
    },
    {
      name: "transit (own collected claim)",
      allow: ["volunteer", "coordinator", "admin"],
      prepareState: (_e, s) => {
        s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!.status = "Collected";
      },
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Collected")!;
        return { op: "transit", version: s.version, claim: c.id };
      },
    },
    {
      name: "extend (own reserved claim)",
      allow: ["volunteer", "coordinator", "admin"],
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!;
        return { op: "extend", version: s.version, claim: c.id };
      },
    },
    {
      name: "release (own reserved claim)",
      allow: ["volunteer", "coordinator", "admin"],
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!;
        return { op: "release", version: s.version, claim: c.id };
      },
    },
    {
      name: "ack (own surplus claim)",
      allow: ["volunteer", "coordinator", "admin"],
      prepareState: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!;
        const n = s.needs.find((x) => x.id === c.need)!;
        n.open = false;
        n.status = "paused";
        c.surplus = c.qty;
        c.alert = Date.now();
      },
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.surplus > 0)!;
        return { op: "ack", version: s.version, claim: c.id };
      },
    },
    {
      name: "reroute (own surplus claim)",
      allow: ["volunteer", "coordinator", "admin"],
      prepareState: (e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!;
        const origNeed = s.needs.find((x) => x.id === c.need)!;
        const lot = s.lots.find((x) => x.id === c.lot)!;
        origNeed.open = false;
        origNeed.status = "paused";
        c.surplus = c.qty;
        s.needs.push({
          id: "N-ALT-ROUTE",
          scope: s.scope,
          site: e.idleShelterSiteId,
          item: lot.item,
          size: lot.size,
          warmth: 2,
          qty: c.qty,
          priority: "High",
          open: true,
          status: "open",
          hash: hash("N-ALT-ROUTE2468"),
          history: [],
        });
      },
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.surplus > 0)!;
        return { op: "reroute", version: s.version, claim: c.id, need: "N-ALT-ROUTE" };
      },
    },
    {
      name: "deliver (own en route claim)",
      allow: ["volunteer", "coordinator", "admin"],
      prepareState: (_e, s) => {
        s.claims.find((x) => x.user === "Dev" && x.status === "Reserved")!.status = "En route";
      },
      buildBody: (_e, s) => {
        const c = s.claims.find((x) => x.user === "Dev" && x.status === "En route")!;
        return { op: "deliver", version: s.version, claim: c.id, pin: "2468" };
      },
    },
    {
      name: "profile_update (own)",
      allow: ["volunteer", "shelter_staff", "point_manager", "coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "profile_update",
        version: s.version,
        displayName: "Updated Name",
        phone: "9999999999",
      }),
    },
    {
      name: "user_update (non-privileged target)",
      allow: ["coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "user_update",
        version: s.version,
        userId: "Vikram",
        siteIds: ["0", "1"],
      }),
    },
    {
      name: "user_role",
      allow: ["admin"],
      buildBody: (_e, s) => ({
        op: "user_role",
        version: s.version,
        userId: "Dev",
        role: "point_manager",
        siteIds: ["0"],
      }),
    },
    {
      name: "user_status (non-privileged target)",
      allow: ["coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "user_status",
        version: s.version,
        userId: "Dev",
        status: "suspended",
        reason: "Shift pause",
      }),
    },
    {
      name: "invite_create (volunteer)",
      allow: ["coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "invite_create",
        version: s.version,
        email: "invitee@blanketrun.local",
        displayName: "Invitee",
        role: "volunteer",
      }),
    },
    {
      name: "invite_create (staff)",
      allow: ["coordinator", "admin"],
      buildBody: (_e, s) => ({
        op: "invite_create",
        version: s.version,
        email: "staffinv@blanketrun.local",
        displayName: "Staff Invitee",
        role: "point_manager",
        siteIds: ["0"],
      }),
    },
    {
      name: "invite_create (admin)",
      allow: ["admin"],
      buildBody: (_e, s) => ({
        op: "invite_create",
        version: s.version,
        email: "admininv@blanketrun.local",
        displayName: "Admin Invitee",
        role: "admin",
      }),
    },
    {
      name: "invite_status (approve pending)",
      allow: ["admin"],
      buildBody: (e, s) => ({
        op: "invite_status",
        version: s.version,
        invitationId: e.pendingInviteId,
        inviteAction: "approve",
      }),
    },
    {
      name: "invite_status (reject volunteer)",
      allow: ["coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "invite_status",
        version: s.version,
        invitationId: e.volunteerInviteId,
        inviteAction: "reject",
      }),
    },
    {
      name: "invite_status (revoke own non-privileged)",
      allow: ["coordinator", "admin"],
      buildBody: (e, s) => ({
        op: "invite_status",
        version: s.version,
        invitationId: e.pendingInviteId,
        inviteAction: "revoke",
      }),
    },
    {
      name: "expire (system only)",
      allow: ["system"],
      buildBody: (_e, s) => ({ op: "expire", version: s.version }),
    },
    {
      name: "weather (system only)",
      allow: ["system"],
      buildBody: (_e, s) => ({ op: "weather", version: s.version, low: 3 }),
    },
  ];

  for (const c of cases) {
    for (const who of ALL_ACTORS) {
      const env = prepareRichBoard();
      const s = await env.db.read(SCOPE_A);
      if (c.prepareState) c.prepareState(env, s, who);
      const actor = actorFor(env.actors, who);
      const body = c.buildBody(env, s, who);
      const targetPath = c.path ?? "/api/action";

      if (who === "bad_tenant") {
        assert.throws(
          () => change(s, actor, body),
          isStatus(403),
          `${c.name} should deny bad_tenant`,
        );
        assert.throws(
          () => authorize(actor, s, String(body.op)),
          isStatus(403),
          `${c.name} Cedar should deny bad_tenant`,
        );
        continue;
      }

      if (c.allow.includes(who)) {
        const res = await request(env.db, actor, targetPath, body, key("allow"));
        assert.equal(
          res.status,
          c.expectedStatus ?? 200,
          `${c.name} should allow ${who}`,
        );
      } else {
        await assert.rejects(
          request(env.db, actor, targetPath, body, key("deny")),
          isStatus(403),
          `${c.name} should deny ${who}`,
        );
      }
    }
  }
});

test("Cross-tenant isolation blocks Org B from reading, mutating, and verifying Org A", async () => {
  const env = prepareRichBoard(SCOPE_A);
  const sA = await env.db.read(SCOPE_A);
  const foreignAdmin: Person = {
    scope: SCOPE_B,
    id: "Karthik",
    role: "admin",
    siteIds: [],
    status: "active",
  };

  for (const op of ["read", "matches", "users_read", "audit_verify", "intake", "site", "upload_view"]) {
    assert.throws(() => authorize(foreignAdmin, sA, op), isStatus(403));
  }

  // Attempting to mutate Org A state directly via domain change() fails with 403.
  assert.throws(
    () =>
      change(sA, foreignAdmin, {
        op: "intake",
        version: sA.version,
        site: "0",
        item: "Blanket",
        qty: 5,
      }),
    isStatus(403),
  );

  // Calling request() with Org B admin reads only Org B board, never Org A records.
  const bUsers = await request(env.db, foreignAdmin, "/api/users");
  assert.equal(bUsers.status, 200);
  const bDash = await request(env.db, foreignAdmin, "/api/dashboard");
  assert.equal(bDash.status, 200);
  if ("state" in bDash && bDash.state) {
    assert.equal(bDash.state.scope, SCOPE_B);
    assert.ok(!bDash.state.lots.some((l) => l.id === env.unclaimedCleanLotId));
    assert.ok(!bDash.state.invitations.some((i) => i.id === env.pendingInviteId));
    assert.ok(!bDash.state.photos.some((ph) => ph.key === env.lotPhotoKey));
  }

  // Foreign claim ownership assertion fails with 403.
  const claimA = sA.claims[0];
  assert.throws(() => assertClaimOwnership(foreignAdmin, claimA), isStatus(403));
});

test("Cross-site isolation, immediate reassignment, and inactive/archived site guards", async () => {
  const env = prepareRichBoard();
  const s = await env.db.read(SCOPE_A);
  const { point_manager: vikram, shelter_staff: meera, admin } = env.actors;

  // Vikram assigned to 0, 2 -> blocked from 1.
  assert.doesNotThrow(() => assertSiteAccess(vikram, "0", "point"));
  assert.doesNotThrow(() => assertSiteAccess(vikram, "2", "point"));
  assert.throws(() => assertSiteAccess(vikram, "1", "point"), isStatus(403));
  assert.throws(() => assertSiteAccess(vikram, "3", "shelter"), isStatus(403));

  await assert.rejects(
    request(env.db, vikram, "/api/action", {
      op: "intake",
      version: s.version,
      site: "1",
      item: "Blanket",
      qty: 5,
    }, key("pm-x")),
    isStatus(403),
  );
  const lotAtSite1 = s.lots.find((l) => l.site === "1")!;
  await assert.rejects(
    request(env.db, vikram, "/api/action", {
      op: "lot_update",
      version: s.version,
      lot: lotAtSite1.id,
      qty: lotAtSite1.qty + 1,
      reason: "Unauthorized site",
    }, key("pm-lu")),
    isStatus(403),
  );

  // Meera assigned to 3, 6 -> blocked from 4, 5.
  assert.doesNotThrow(() => assertSiteAccess(meera, "3", "shelter"));
  assert.doesNotThrow(() => assertSiteAccess(meera, "6", "shelter"));
  assert.throws(() => assertSiteAccess(meera, "4", "shelter"), isStatus(403));
  assert.throws(() => assertSiteAccess(meera, "5", "shelter"), isStatus(403));
  await assert.rejects(
    request(env.db, meera, "/api/action", {
      op: "need",
      version: s.version,
      site: "4",
      item: "Blanket",
      qty: 5,
    }, key("sh-x")),
    isStatus(403),
  );
  const needAtSite4 = s.needs.find((n) => n.site === "4")!;
  await assert.rejects(
    request(env.db, meera, "/api/action", {
      op: "edit",
      version: s.version,
      need: needAtSite4.id,
      qty: 99,
    }, key("sh-ed")),
    isStatus(403),
  );

  // Site reassignment takes effect immediately via resolveLocalPrincipal.
  const reassigned = await request(env.db, admin, "/api/action", {
    op: "user_update",
    version: s.version,
    userId: "Vikram",
    siteIds: ["1"],
  }, key("reassign"));
  assert.equal(reassigned.status, 200);
  await assert.rejects(
    request(env.db, vikram, "/api/action", {
      op: "intake",
      version: reassigned.version,
      site: "0",
      item: "Blanket",
      qty: 4,
    }, key("old-site")),
    isStatus(403),
  );
  const nowAllowed = await request(env.db, vikram, "/api/action", {
    op: "intake",
    version: reassigned.version,
    site: "1",
    item: "Blanket",
    qty: 4,
  }, key("new-site"));
  assert.equal(nowAllowed.status, 200);

  // Deactivated and archived sites reject new intake, need, and claims.
  let v = nowAllowed.version!;
  const deactPt = await request(env.db, admin, "/api/action", {
    op: "site_status",
    version: v,
    site: env.idlePointSiteId,
    status: "inactive",
  }, key("deact-pt"));
  v = deactPt.version!;
  await assert.rejects(
    request(env.db, admin, "/api/action", {
      op: "intake",
      version: v,
      site: env.idlePointSiteId,
      item: "Blanket",
      qty: 5,
    }, key("inact-in")),
    isStatus(409),
  );

  const archSh = await request(env.db, admin, "/api/action", {
    op: "site_status",
    version: v,
    site: env.idleShelterSiteId,
    status: "archived",
  }, key("arch-sh"));
  v = archSh.version!;
  await assert.rejects(
    request(env.db, admin, "/api/action", {
      op: "need",
      version: v,
      site: env.idleShelterSiteId,
      item: "Blanket",
      qty: 5,
    }, key("arch-nd")),
    isStatus(409),
  );

  // Inactive point lot and archived shelter need must not match or allow claims.
  const latest = await env.db.read(SCOPE_A);
  latest.lots.push({
    id: "LOT-INACT",
    scope: SCOPE_A,
    site: env.idlePointSiteId,
    item: "Cap",
    size: "Any",
    warmth: 5,
    qty: 10,
    condition: "Good",
    status: "active",
    history: [],
  });
  latest.needs.push({
    id: "NEED-INACT",
    scope: SCOPE_A,
    site: env.idleShelterSiteId,
    item: "Cap",
    size: "Any",
    warmth: 2,
    qty: 10,
    priority: "High",
    open: true,
    status: "open",
    hash: hash("NEED-INACT2468"),
    history: [],
  });
  assert.ok(!matches(latest, "Dev").some((m) => m.l.id === "LOT-INACT" || m.n.id === "NEED-INACT"));
  await assert.rejects(
    request(env.db, env.actors.volunteer, "/api/claims", {
      op: "claim",
      version: latest.version,
      lot: "LOT-INACT",
      need: "NEED-INACT",
    }, key("claim-in")),
    isStatus(409),
  );
});

test("Volunteer ownership prevents accessing or mutating another volunteer claim or profile", async () => {
  const env = prepareRichBoard();
  const s = await env.db.read(SCOPE_A);
  const dev = env.actors.volunteer;
  const miraClaim = s.claims.find((c) => c.user === "Mira")!;

  // Dev dashboard does not expose Mira's claim.
  const devDash = await request(env.db, dev, "/api/dashboard");
  assert.equal(devDash.status, 200);
  if ("state" in devDash && devDash.state) {
    assert.ok(devDash.state.claims.every((c) => c.user === "Dev"));
    assert.ok(!devDash.state.claims.some((c) => c.id === miraClaim.id));
  }

  for (const op of ["release", "pickup", "transit", "reroute", "deliver"]) {
    const extra =
      op === "pickup"
        ? { qty: miraClaim.qty }
        : op === "reroute"
          ? { need: "N0" }
          : op === "deliver"
            ? { pin: "2468" }
            : {};
    await assert.rejects(
      request(env.db, dev, "/api/action", {
        op,
        version: s.version,
        claim: miraClaim.id,
        ...extra,
      }, key(`own-${op}`)),
      isStatus(403),
      `Dev must not be able to ${op} Mira's claim`,
    );
  }

  // Dev cannot edit Mira's profile.
  await assert.rejects(
    request(env.db, dev, "/api/action", {
      op: "profile_update",
      version: s.version,
      userId: "Mira",
      displayName: "Hijacked",
    }, key("prof-hijack")),
    isStatus(403),
  );

  // Dev cannot bypass PIN verification on own En route claim.
  const devClaim = s.claims.find((c) => c.user === "Dev")!;
  devClaim.status = "En route";
  const badPin = await request(env.db, dev, "/api/action", {
    op: "deliver",
    version: s.version,
    claim: devClaim.id,
    pin: "0000",
  }, key("bad-pin"));
  assert.equal(badPin.status, 403);
  assert.equal((await env.db.read(SCOPE_A)).claims.find((c) => c.id === devClaim.id)?.status, "En route");
});

test("resolvePrincipalFromJwt fails closed on invalid token_use, scope, groups, status, and demotions", () => {
  const s = seed(SCOPE_A);
  const now = Date.now();
  s.users.push(
    {
      id: "revoked_user",
      scope: SCOPE_A,
      email: "rev@blanketrun.local",
      displayName: "Revoked",
      role: "coordinator",
      siteIds: [],
      status: "revoked",
      createdAt: now,
      updatedAt: now,
      history: [],
    },
    {
      id: "demoted_user",
      scope: SCOPE_A,
      email: "dem@blanketrun.local",
      displayName: "Demoted",
      role: "volunteer",
      siteIds: [],
      status: "active",
      createdAt: now,
      updatedAt: now,
      history: [],
    },
    {
      id: "tie_mismatch",
      scope: SCOPE_A,
      email: "tie@blanketrun.local",
      displayName: "Tie",
      role: "shelter_staff",
      siteIds: ["3"],
      status: "active",
      createdAt: now,
      updatedAt: now,
      history: [],
    },
  );

  const baseJwt = (overrides: Record<string, unknown> = {}) => ({
    token_use: "id",
    "custom:orgId": "orgA",
    "custom:cityCode": "cityA",
    "cognito:groups": ["volunteer"],
    "cognito:username": "fresh_vol",
    ...overrides,
  });

  // Missing or non-id token_use.
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ token_use: undefined }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ token_use: "access" }), s), isStatus(403));

  // Invalid org or city chars.
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "custom:orgId": "org/bad" }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "custom:cityCode": "city space" }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "custom:orgId": "" }), s), isStatus(403));

  // 0 groups or >1 groups (fail-closed).
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "cognito:groups": [] }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "cognito:groups": ["unknown_group"] }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "cognito:groups": ["volunteer", "admin"] }), s), isStatus(403));
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "cognito:groups": "[point_manager,shelter_staff]" }), s), isStatus(403));
  assert.deepEqual(parseCognitoGroups("[admin, volunteer]"), ["admin", "volunteer"]);

  // Missing username and sub.
  assert.throws(() => resolvePrincipalFromJwt(baseJwt({ "cognito:username": "", sub: "" }), s), isStatus(403));

  // Suspended and revoked users blocked immediately even with valid admin JWT.
  assert.throws(
    () =>
      resolvePrincipalFromJwt(
        baseJwt({ "cognito:username": "SuspendedUser", "cognito:groups": ["admin"] }),
        s,
      ),
    isStatus(403),
  );
  assert.throws(
    () =>
      resolvePrincipalFromJwt(
        baseJwt({ "cognito:username": "revoked_user", "cognito:groups": ["admin"] }),
        s,
      ),
    isStatus(403),
  );

  // Stale higher JWT downgraded to authoritative DB role (demotion floor).
  const demoted = resolvePrincipalFromJwt(
    baseJwt({
      "cognito:username": "demoted_user",
      "cognito:groups": ["admin"],
      role: "admin",
      siteIds: ["0", "1"],
    }),
    s,
  );
  assert.equal(demoted.role, "volunteer");
  assert.deepEqual(demoted.siteIds, []);

  // Tie-rank mismatch (point_manager vs shelter_staff) downgrades to volunteer.
  const tie = resolvePrincipalFromJwt(
    baseJwt({
      "cognito:username": "tie_mismatch",
      "cognito:groups": ["point_manager"],
    }),
    s,
  );
  assert.equal(tie.role, "volunteer");
  assert.deepEqual(tie.siteIds, ["3"]);

  // Client-supplied role/site/scope fields inside JWT outside custom claims are ignored.
  const spoofed = resolvePrincipalFromJwt(
    baseJwt({
      "cognito:username": "Dev",
      "cognito:groups": ["volunteer"],
      role: "admin",
      scope: "evil#scope",
      siteIds: ["0", "1"],
    }),
    s,
  );
  assert.equal(spoofed.role, "volunteer");
  assert.equal(spoofed.scope, SCOPE_A);
  assert.deepEqual(spoofed.siteIds, []);

  // Verify authorize rejects non-active user even if passed directly in Person.
  assert.throws(
    () => authorize({ scope: SCOPE_A, id: "SuspendedUser", role: "admin", status: "active" }, s, "read"),
    isStatus(403),
  );
});

test("Projection leakage guards hide secrets, events, unrelated sites, claims, and private profiles", async () => {
  const env = prepareRichBoard();
  const s = await env.db.read(SCOPE_A);
  const fullRoles: Role[] = ["volunteer", "shelter_staff", "point_manager", "coordinator", "admin"];

  for (const role of fullRoles) {
    const actor = env.actors[role];
    const dash = await request(env.db, actor, "/api/dashboard");
    assert.equal(dash.status, 200);
    assert.ok("state" in dash && dash.state);
    const st = dash.state;

    // Need secrets never present for any role.
    for (const n of st.needs) {
      assert.equal("hash" in n, false, `need.hash leaked to ${role}`);
      assert.equal("attempts" in n, false, `need.attempts leaked to ${role}`);
      assert.equal("lock" in n, false, `need.lock leaked to ${role}`);
    }
    // Invitation tokenHash never leaked with a non-empty value for any role.
    for (const inv of st.invitations) {
      assert.ok(!inv.tokenHash, `invitation.tokenHash leaked to ${role}`);
    }
    // Events only visible to admin.
    if (role === "admin") {
      assert.ok(st.events.length >= 2);
    } else {
      assert.deepEqual(st.events, [], `events leaked to ${role}`);
    }

    if (role === "volunteer") {
      assert.ok(st.claims.every((c) => c.user === "Dev"));
      assert.deepEqual(st.users, []);
      assert.deepEqual(st.invitations, []);
      assert.deepEqual(st.profiles.map((x) => x.id), ["Dev"]);
      // _stock and _demand summaries must be accurate.
      for (const l of st.lots) {
        const expected = stock(s, l);
        assert.deepEqual(l._stock, expected);
      }
      assert.ok(st.needs.every((n) => n._demand !== undefined));
    }

    if (role === "point_manager") {
      // Only assigned points 0, 2 lots and linked claims.
      assert.ok(st.lots.every((l) => ["0", "2"].includes(l.site)));
      assert.ok(!st.lots.some((l) => l.site === "1"));
      const pmLotIds = new Set(st.lots.map((l) => l.id));
      assert.ok(st.claims.every((c) => pmLotIds.has(c.lot)));
      assert.ok(st.profiles.every((x) => x.id === "Vikram"));
      assert.ok(!st.profiles.some((x) => x.phone === "9876543210"));
      assert.deepEqual(st.users, []);
      assert.ok(st.photos.every((ph) => ph.kind === "lot" && ["0", "2"].includes(ph.site)));
    }

    if (role === "shelter_staff") {
      assert.ok(st.needs.every((n) => ["3", "6"].includes(n.site)));
      assert.ok(!st.needs.some((n) => ["4", "5"].includes(n.site)));
      const shNeedIds = new Set(st.needs.map((n) => n.id));
      assert.ok(st.claims.every((c) => shNeedIds.has(c.need)));
      assert.ok(st.profiles.every((x) => x.id === "Meera"));
      assert.ok(!st.profiles.some((x) => x.phone === "9876543210"));
      assert.deepEqual(st.users, []);
      assert.ok(st.photos.every((ph) => ph.kind === "delivery" && ["3", "6"].includes(ph.site)));
    }

    if (role === "coordinator") {
      assert.ok(st.users.every((u) => u.role !== "admin" && u.role !== "coordinator"));
      assert.ok(st.invitations.every((inv) => inv.role !== "admin" && inv.role !== "coordinator"));
      assert.ok(st.profiles.every((x) => x.phone === undefined && x.notes === undefined));
    }
  }

  // /api/users projection also strips tokenHash and privileged users for coordinator.
  const coordUsers = await request(env.db, env.actors.coordinator, "/api/users");
  assert.ok("users" in coordUsers && "invitations" in coordUsers);
  assert.ok(coordUsers.users.every((u) => u.role !== "admin" && u.role !== "coordinator"));
  assert.ok(coordUsers.invitations.every((i) => !i.tokenHash));
});

test("Self-escalation, lockout, and coordinator boundary guards hold", async () => {
  const env = prepareRichBoard();
  const s = await env.db.read(SCOPE_A);
  const { admin, coordinator } = env.actors;

  // Admin cannot change own role or suspend/revoke self.
  await assert.rejects(
    request(env.db, admin, "/api/action", {
      op: "user_role",
      version: s.version,
      userId: "Karthik",
      role: "volunteer",
    }, key("self-role")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, admin, "/api/action", {
      op: "user_status",
      version: s.version,
      userId: "Karthik",
      status: "suspended",
    }, key("self-susp")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, admin, "/api/action", {
      op: "user_status",
      version: s.version,
      userId: "Karthik",
      status: "revoked",
    }, key("self-rev")),
    isStatus(403),
  );

  // Cannot demote or suspend last active admin.
  const singleAdminDb: DB = new Memory();
  const single = seed(SCOPE_A);
  (singleAdminDb as Memory).boards.set(SCOPE_A, single);
  const actingSysAdmin: Person = { scope: SCOPE_A, id: "RootOps", role: "admin", siteIds: [], status: "active" };
  await assert.rejects(
    request(singleAdminDb, actingSysAdmin, "/api/action", {
      op: "user_role",
      version: single.version,
      userId: "Karthik",
      role: "coordinator",
    }, key("last-role")),
    isStatus(409),
  );
  await assert.rejects(
    request(singleAdminDb, actingSysAdmin, "/api/action", {
      op: "user_status",
      version: single.version,
      userId: "Karthik",
      status: "suspended",
    }, key("last-susp")),
    isStatus(409),
  );

  // Coordinator cannot update, suspend, or invite admin/coordinator users.
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "user_update",
      version: s.version,
      userId: env.secondAdminId,
      displayName: "Blocked",
    }, key("coord-adm-u")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "user_status",
      version: s.version,
      userId: "Karthik",
      status: "suspended",
    }, key("coord-adm-s")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "user_status",
      version: s.version,
      userId: "Ananya",
      status: "suspended",
    }, key("coord-self")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "invite_create",
      version: s.version,
      email: "c2@blanketrun.local",
      displayName: "Coord Two",
      role: "coordinator",
    }, key("coord-inv")),
    isStatus(403),
  );

  // Coordinator cannot approve pending staff invite or reject staff invite.
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "invite_status",
      version: s.version,
      invitationId: env.pendingInviteId,
      inviteAction: "approve",
    }, key("coord-app")),
    isStatus(403),
  );
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "invite_status",
      version: s.version,
      invitationId: env.pendingInviteId,
      inviteAction: "reject",
    }, key("coord-rej")),
    isStatus(403),
  );

  // Coordinator cannot revoke an invite created by someone else.
  const adminInvite = (await request(env.db, admin, "/api/action", {
    op: "invite_create",
    version: s.version,
    email: "v-admin@blanketrun.local",
    displayName: "Admin Invited Vol",
    role: "volunteer",
  }, key("adm-inv-c"))) as Result;
  assert.equal(adminInvite.status, 200);
  await assert.rejects(
    request(env.db, coordinator, "/api/action", {
      op: "invite_status",
      version: adminInvite.version,
      invitationId: adminInvite.invitation!.id,
      inviteAction: "revoke",
    }, key("coord-rev-oth")),
    isStatus(403),
  );

  assert.throws(() => assertTargetUserManageable(coordinator, "admin", "update"), isStatus(403));
  assert.throws(() => assertTargetUserManageable(coordinator, "coordinator", "status"), isStatus(403));
  assert.throws(() => assertTargetUserManageable(coordinator, "volunteer", "role"), isStatus(403));
  assert.doesNotThrow(() => assertTargetUserManageable(admin, "admin", "role"));

  // Full board stays invariant-clean.
  assert.deepEqual(audit(await env.db.read(SCOPE_A)), []);
});
