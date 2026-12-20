import test from "node:test";
import assert from "node:assert/strict";
import jpeg from "jpeg-js";
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminGetUserCommand,
  AdminInitiateAuthCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  AdminUserGlobalSignOutCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import {
  DEMO_USERS,
  GUEST_USER,
  createCognitoUserSafely,
  ensureDemoIdentity,
  ensureGuestIdentity,
  isReservedUsername,
  publicVolunteerSignup,
  setCognitoUserEnabled,
  syncCognitoUserRole,
  type SendClient,
} from "../backend/src/cognito.ts";
import {
  MAX_PHOTO_BYTES,
  presignPhotoUpload,
  presignPhotoView,
  reencodePhotoToClean,
  validateRawKeyOwnership,
} from "../backend/src/uploads.ts";
import { assertPhotoAccess, canViewPhoto } from "../backend/src/auth.ts";
import { Problem, seed } from "../backend/src/domain.ts";
import type { Person, PhotoRecord } from "../packages/shared.ts";

const isStatus = (code: number) => (err: unknown): boolean =>
  err instanceof Problem && err.status === code;

function makeTinyJpeg(): Uint8Array {
  const rgba = new Uint8Array([
    255, 0, 0, 255,
    0, 255, 0, 255,
    0, 0, 255, 255,
    255, 255, 0, 255,
  ]);
  return jpeg.encode({ data: rgba, width: 2, height: 2 }, 90).data;
}

class MockClient implements SendClient {
  calls: Array<{ name: string; cmd: any }> = [];
  constructor(private handler: (cmd: any) => Promise<any> | any) {}
  async send(cmd: any) {
    this.calls.push({ name: cmd.constructor.name, cmd });
    return await this.handler(cmd);
  }
}

test("createCognitoUserSafely validates password before create and rolls back on password or group failure", async () => {
  const weakClient = new MockClient(() => ({}));
  await assert.rejects(
    createCognitoUserSafely(weakClient, {
      userPoolId: "pool-1",
      username: "alice_1",
      email: "alice@example.com",
      password: "weak",
      orgId: "orgA",
      cityCode: "cityA",
      role: "volunteer",
    }),
    isStatus(422),
  );
  // No AdminCreateUserCommand issued when password policy fails!
  assert.equal(weakClient.calls.length, 0);

  // Rollback if AdminSetUserPasswordCommand fails.
  const pwFailClient = new MockClient((cmd) => {
    if (cmd instanceof AdminSetUserPasswordCommand) {
      const e = new Error("Rejected by Cognito");
      e.name = "InvalidPasswordException";
      throw e;
    }
    return {};
  });
  await assert.rejects(
    createCognitoUserSafely(pwFailClient, {
      userPoolId: "pool-1",
      username: "alice_2",
      email: "alice2@example.com",
      password: "StrongPassword#1",
      orgId: "orgA",
      cityCode: "cityA",
      role: "volunteer",
    }),
    isStatus(422),
  );
  assert.ok(pwFailClient.calls.some((c) => c.cmd instanceof AdminCreateUserCommand));
  assert.ok(pwFailClient.calls.some((c) => c.cmd instanceof AdminDeleteUserCommand));

  // Rollback if AdminAddUserToGroupCommand fails.
  const grpFailClient = new MockClient((cmd) => {
    if (cmd instanceof AdminAddUserToGroupCommand) {
      throw new Error("Group error");
    }
    return {};
  });
  await assert.rejects(
    createCognitoUserSafely(grpFailClient, {
      userPoolId: "pool-1",
      username: "alice_3",
      email: "alice3@example.com",
      password: "StrongPassword#1",
      orgId: "orgA",
      cityCode: "cityA",
      role: "point_manager",
      siteIds: ["0"],
    }),
    /Group error/,
  );
  assert.ok(grpFailClient.calls.some((c) => c.cmd instanceof AdminDeleteUserCommand));
});

test("syncCognitoUserRole removes old groups, adds next group, and globally signs out", async () => {
  const client = new MockClient((cmd) => {
    if (cmd instanceof AdminListGroupsForUserCommand) {
      return {
        Groups: [{ GroupName: "coordinator" }, { GroupName: "point_manager" }, { GroupName: "custom_nonrole" }],
      };
    }
    return {};
  });
  const res = await syncCognitoUserRole(client, {
    userPoolId: "pool-1",
    username: "vikram_1",
    nextRole: "shelter_staff",
  });
  assert.deepEqual(res.removed, ["coordinator", "point_manager"]);
  assert.equal(res.role, "shelter_staff");

  const removed = client.calls
    .filter((c) => c.cmd instanceof AdminRemoveUserFromGroupCommand)
    .map((c) => c.cmd.input.GroupName);
  assert.deepEqual(removed, ["coordinator", "point_manager"]);
  const added = client.calls
    .filter((c) => c.cmd instanceof AdminAddUserToGroupCommand)
    .map((c) => c.cmd.input.GroupName);
  assert.deepEqual(added, ["shelter_staff"]);
  assert.ok(client.calls.some((c) => c.cmd instanceof AdminUserGlobalSignOutCommand));
});

test("setCognitoUserEnabled disables and globally signs out; enable does not sign out", async () => {
  const disableClient = new MockClient(() => ({}));
  await setCognitoUserEnabled(disableClient, {
    userPoolId: "pool-1",
    username: "dev_user",
    enabled: false,
  });
  assert.ok(disableClient.calls.some((c) => c.cmd instanceof AdminDisableUserCommand));
  assert.ok(disableClient.calls.some((c) => c.cmd instanceof AdminUserGlobalSignOutCommand));

  const enableClient = new MockClient(() => ({}));
  await setCognitoUserEnabled(enableClient, {
    userPoolId: "pool-1",
    username: "dev_user",
    enabled: true,
  });
  assert.ok(enableClient.calls.some((c) => c.cmd instanceof AdminEnableUserCommand));
  assert.equal(enableClient.calls.some((c) => c.cmd instanceof AdminUserGlobalSignOutCommand), false);
});

test("ensureGuestIdentity assigns volunteer only, handles UsernameExistsException race, and strips stray privileged groups", async () => {
  // Cold-start race: AdminGetUser -> UserNotFoundException, AdminCreateUser -> UsernameExistsException,
  // then convergence strips stray admin group and signs out before auth.
  const client = new MockClient((cmd) => {
    if (cmd instanceof AdminGetUserCommand) {
      const e = new Error("Missing");
      e.name = "UserNotFoundException";
      throw e;
    }
    if (cmd instanceof AdminCreateUserCommand) {
      const e = new Error("Exists");
      e.name = "UsernameExistsException";
      throw e;
    }
    if (cmd instanceof AdminListGroupsForUserCommand) {
      return { Groups: [{ GroupName: "admin" }, { GroupName: "coordinator" }] };
    }
    if (cmd instanceof AdminInitiateAuthCommand) {
      return { AuthenticationResult: { IdToken: "guest-id-token" } };
    }
    return {};
  });

  const result = await ensureGuestIdentity(client, {
    userPoolId: "pool-1",
    clientId: "client-1",
    password: "GuestPassword#1",
  });
  assert.equal(result.idToken, "guest-id-token");

  const removed = client.calls
    .filter((c) => c.cmd instanceof AdminRemoveUserFromGroupCommand)
    .map((c) => c.cmd.input.GroupName);
  assert.deepEqual(removed, ["admin", "coordinator"]);
  const added = client.calls
    .filter((c) => c.cmd instanceof AdminAddUserToGroupCommand)
    .map((c) => c.cmd.input.GroupName);
  assert.deepEqual(added, ["volunteer"]);
  assert.ok(client.calls.some((c) => c.cmd instanceof AdminUserGlobalSignOutCommand));

  // New guest creation path assigns volunteer only.
  const freshClient = new MockClient((cmd) => {
    if (cmd instanceof AdminGetUserCommand) {
      const e = new Error("Missing");
      e.name = "UserNotFoundException";
      throw e;
    }
    if (cmd instanceof AdminInitiateAuthCommand) {
      return { AuthenticationResult: { IdToken: "fresh-token" } };
    }
    return {};
  });
  await ensureGuestIdentity(freshClient, {
    userPoolId: "pool-1",
    clientId: "client-1",
    password: "GuestPassword#1",
  });
  const createAdd = freshClient.calls.find((c) => c.cmd instanceof AdminAddUserToGroupCommand);
  assert.equal(createAdd?.cmd.input.GroupName, "volunteer");
});

test("ensureDemoIdentity validates role, provisions single-role Cognito user, and strips stray groups", async () => {
  const invalidClient = new MockClient(() => ({}));
  await assert.rejects(
    ensureDemoIdentity(invalidClient, {
      userPoolId: "pool-1",
      clientId: "client-1",
      password: "DemoPassword#1",
      role: "superadmin" as any,
    }),
    isStatus(422),
  );

  // Existing demo_coordinator with stray admin + volunteer groups converges to coordinator only
  const existingClient = new MockClient((cmd) => {
    if (cmd instanceof AdminListGroupsForUserCommand) {
      return { Groups: [{ GroupName: "admin" }, { GroupName: "volunteer" }] };
    }
    if (cmd instanceof AdminInitiateAuthCommand) {
      return {
        AuthenticationResult: {
          IdToken: "demo-id-token",
          AccessToken: "demo-access-token",
          RefreshToken: "demo-refresh-token",
        },
      };
    }
    return {};
  });

  const session = await ensureDemoIdentity(existingClient, {
    userPoolId: "pool-1",
    clientId: "client-1",
    password: "DemoPassword#1",
    role: "coordinator",
  });
  assert.equal(session.idToken, "demo-id-token");
  assert.equal(session.accessToken, "demo-access-token");
  assert.equal(session.refreshToken, "demo-refresh-token");
  assert.equal(session.username, "demo_coordinator");
  assert.equal(session.role, "coordinator");
  assert.equal(session.scope, "demo#south_delhi");

  const removedGroups = existingClient.calls
    .filter((c) => c.cmd instanceof AdminRemoveUserFromGroupCommand)
    .map((c) => c.cmd.input.GroupName)
    .sort();
  assert.deepEqual(removedGroups, ["admin", "volunteer"]);
  const addedGroups = existingClient.calls
    .filter((c) => c.cmd instanceof AdminAddUserToGroupCommand)
    .map((c) => c.cmd.input.GroupName);
  assert.deepEqual(addedGroups, ["coordinator"]);
  assert.ok(
    existingClient.calls.some((c) => c.cmd instanceof AdminUserGlobalSignOutCommand),
  );

  // Fresh demo_shelter_staff assigns default site custom attribute
  const freshClient = new MockClient((cmd) => {
    if (cmd instanceof AdminGetUserCommand) {
      const err = new Error("Not found");
      err.name = "UserNotFoundException";
      throw err;
    }
    if (cmd instanceof AdminInitiateAuthCommand) {
      return { AuthenticationResult: { IdToken: "staff-id-token" } };
    }
    return {};
  });
  const staff = await ensureDemoIdentity(freshClient, {
    userPoolId: "pool-1",
    clientId: "client-1",
    password: "DemoPassword#1",
    role: "shelter_staff",
    siteIds: ["3", "6"],
  });
  assert.equal(staff.username, "demo_shelter_staff");
  assert.equal(staff.idToken, "staff-id-token");
  const createCall = freshClient.calls.find(
    (c) => c.cmd instanceof AdminCreateUserCommand,
  );
  assert.equal(createCall?.cmd.input.Username, "demo_shelter_staff");
  const attrs = createCall?.cmd.input.UserAttributes as Array<{ Name: string; Value: string }>;
  assert.equal(attrs.find((a) => a.Name === "custom:site")?.Value, "3");
});

test("publicVolunteerSignup enforces disabled flag, blocks guest_demo, ignores spoofed claims, sets email_verified false", async () => {
  const client = new MockClient(() => ({}));

  await assert.rejects(
    publicVolunteerSignup(client, {
      userPoolId: "pool-1",
      publicScope: "publicOrg#delhi",
      enabled: false,
      raw: { username: "newvol", email: "v@example.com", password: "StrongPassword#1" },
    }),
    isStatus(403),
  );

  await assert.rejects(
    publicVolunteerSignup(client, {
      userPoolId: "pool-1",
      publicScope: "publicOrg#delhi",
      enabled: true,
      raw: { username: GUEST_USER, email: "g@example.com", password: "StrongPassword#1" },
    }),
    isStatus(422),
  );

  for (const reserved of Object.values(DEMO_USERS)) {
    assert.equal(isReservedUsername(reserved), true);
    await assert.rejects(
      publicVolunteerSignup(client, {
        userPoolId: "pool-1",
        publicScope: "publicOrg#delhi",
        enabled: true,
        raw: { username: reserved, email: "r@example.com", password: "StrongPassword#1" },
      }),
      isStatus(422),
    );
  }

  const created = await publicVolunteerSignup(client, {
    userPoolId: "pool-1",
    publicScope: "publicOrg#delhi",
    enabled: true,
    raw: {
      username: "public_vol1",
      email: "pub@example.com",
      password: "StrongPassword#1",
      role: "admin",
      orgId: "evilOrg",
      cityCode: "evilCity",
      siteIds: ["0", "1"],
      emailVerified: true,
    },
  });
  assert.deepEqual(created, {
    ok: true,
    username: "public_vol1",
    role: "volunteer",
    scope: "publicOrg#delhi",
  });

  const createCall = client.calls.find((c) => c.cmd instanceof AdminCreateUserCommand)!.cmd.input;
  const attrs = Object.fromEntries(createCall.UserAttributes.map((a: any) => [a.Name, a.Value]));
  assert.equal(attrs.email_verified, "false");
  assert.equal(attrs["custom:orgId"], "publicOrg");
  assert.equal(attrs["custom:cityCode"], "delhi");
  assert.equal(attrs["custom:site"], undefined);

  const groupCall = client.calls.find((c) => c.cmd instanceof AdminAddUserToGroupCommand)!.cmd.input;
  assert.equal(groupCall.GroupName, "volunteer");
});

test("presignPhotoUpload validates MIME, size, segments, TTL cap, and signable headers", async () => {
  const client = new MockClient(() => ({}));
  let capturedOpts: { expiresIn?: number; signableHeaders?: Set<string> } | undefined;
  let capturedCmd: any;
  const signFn = async (_c: any, cmd: any, opts?: any) => {
    capturedCmd = cmd;
    capturedOpts = opts;
    return "https://s3.example.test/signed-put";
  };

  const base = {
    bucket: "photos-bucket",
    org: "orgA",
    city: "cityA",
    site: "0",
    ownerSub: "Vikram",
    kind: "lot" as const,
    size: 1024,
    contentType: "image/jpeg",
    expiresIn: 9999,
  };

  const ok = await presignPhotoUpload(client, base, signFn);
  assert.equal(ok.expiresIn, 300);
  assert.equal(capturedOpts?.expiresIn, 300);
  assert.ok(capturedOpts?.signableHeaders?.has("content-type"));
  assert.ok(capturedOpts?.signableHeaders?.has("content-length"));
  assert.ok(capturedCmd instanceof PutObjectCommand);
  assert.equal(capturedCmd.input.ContentType, "image/jpeg");
  assert.equal(capturedCmd.input.ContentLength, 1024);

  await assert.rejects(presignPhotoUpload(client, { ...base, contentType: "image/png" }, signFn), isStatus(422));
  await assert.rejects(presignPhotoUpload(client, { ...base, size: 0 }, signFn), isStatus(422));
  await assert.rejects(presignPhotoUpload(client, { ...base, size: MAX_PHOTO_BYTES + 1 }, signFn), isStatus(422));
  await assert.rejects(presignPhotoUpload(client, { ...base, org: "bad..org" }, signFn), isStatus(422));
  await assert.rejects(presignPhotoUpload(client, { ...base, site: "0/1" }, signFn), isStatus(422));
  await assert.rejects(presignPhotoUpload(client, { ...base, ownerSub: "../admin" }, signFn), isStatus(422));
});

test("validateRawKeyOwnership and reencodePhotoToClean handle valid JPEG, corrupt bytes, and oversize payloads", async () => {
  assert.equal(validateRawKeyOwnership("raw/orgA/cityA/0/Vikram/abc-123.jpg", "orgA", "cityA", "Vikram"), true);
  assert.equal(validateRawKeyOwnership("raw/orgB/cityA/0/Vikram/abc.jpg", "orgA", "cityA", "Vikram"), false);
  assert.equal(validateRawKeyOwnership("raw/orgA/cityB/0/Vikram/abc.jpg", "orgA", "cityA", "Vikram"), false);
  assert.equal(validateRawKeyOwnership("raw/orgA/cityA/0/Other/abc.jpg", "orgA", "cityA", "Vikram"), false);
  assert.equal(validateRawKeyOwnership("raw/orgA/cityA/../Vikram/abc.jpg", "orgA", "cityA", "Vikram"), false);
  assert.equal(validateRawKeyOwnership("raw/orgA/cityA/0/Vikram/abc.png", "orgA", "cityA", "Vikram"), false);

  const validJpeg = makeTinyJpeg();
  const s3Client = new MockClient((cmd) => {
    if (cmd instanceof GetObjectCommand) {
      return {
        ContentLength: validJpeg.byteLength,
        Body: { transformToByteArray: async () => validJpeg, destroy: () => {} },
      };
    }
    return {};
  });
  const res = await reencodePhotoToClean(s3Client, {
    bucket: "photos-bucket",
    rawKey: "raw/orgA/cityA/0/Vikram/abc-1.jpg",
    expectedOrg: "orgA",
    expectedCity: "cityA",
    expectedOwnerSub: "Vikram",
  });
  assert.equal(res.cleanKey, "clean/orgA/cityA/0/Vikram/abc-1.jpg");
  assert.equal(res.site, "0");
  const putCall = s3Client.calls.find((c) => c.cmd instanceof PutObjectCommand)!;
  assert.equal(putCall.cmd.input.Key, res.cleanKey);
  assert.ok(s3Client.calls.some((c) => c.cmd instanceof DeleteObjectCommand));

  // Corrupt bytes rejected.
  const corruptClient = new MockClient((cmd) => {
    if (cmd instanceof GetObjectCommand) {
      const bad = new TextEncoder().encode("not a real jpeg");
      return {
        ContentLength: bad.byteLength,
        Body: { transformToByteArray: async () => bad, destroy: () => {} },
      };
    }
    return {};
  });
  await assert.rejects(
    reencodePhotoToClean(corruptClient, {
      bucket: "photos-bucket",
      rawKey: "raw/orgA/cityA/0/Vikram/bad-1.jpg",
      expectedOrg: "orgA",
      expectedCity: "cityA",
      expectedOwnerSub: "Vikram",
    }),
    isStatus(422),
  );

  // Oversize payload rejected.
  let destroyed = false;
  const bigClient = new MockClient((cmd) => {
    if (cmd instanceof GetObjectCommand) {
      return {
        ContentLength: MAX_PHOTO_BYTES + 10,
        Body: { transformToByteArray: async () => validJpeg, destroy: () => { destroyed = true; } },
      };
    }
    return {};
  });
  await assert.rejects(
    reencodePhotoToClean(bigClient, {
      bucket: "photos-bucket",
      rawKey: "raw/orgA/cityA/0/Vikram/big-1.jpg",
      expectedOrg: "orgA",
      expectedCity: "cityA",
      expectedOwnerSub: "Vikram",
    }),
    isStatus(422),
  );
  assert.equal(destroyed, true);

  // Wrong owner rejected before calling S3.
  const noCallClient = new MockClient(() => ({}));
  await assert.rejects(
    reencodePhotoToClean(noCallClient, {
      bucket: "photos-bucket",
      rawKey: "raw/orgA/cityA/0/Other/x.jpg",
      expectedOrg: "orgA",
      expectedCity: "cityA",
      expectedOwnerSub: "Vikram",
    }),
    isStatus(403),
  );
  assert.equal(noCallClient.calls.length, 0);
});

test("presignPhotoView blocks traversal, cross-tenant, wrong extension, and caps TTL at 300s", async () => {
  const client = new MockClient(() => ({}));
  let capturedExpires = 0;
  const signFn = async (_c: any, _cmd: any, opts?: any) => {
    capturedExpires = opts?.expiresIn ?? 0;
    return "https://s3.example.test/signed-get";
  };

  const ok = await presignPhotoView(
    client,
    {
      bucket: "photos-bucket",
      cleanKey: "clean/orgA/cityA/0/Vikram/abc-1.jpg",
      expectedOrg: "orgA",
      expectedCity: "cityA",
      expiresIn: 600,
    },
    signFn,
  );
  assert.equal(ok.expiresIn, 300);
  assert.equal(capturedExpires, 300);

  for (const badKey of [
    "clean/orgB/cityA/0/Vikram/abc.jpg",
    "clean/orgA/cityB/0/Vikram/abc.jpg",
    "clean/orgA/cityA/../secret/abc.jpg",
    "raw/orgA/cityA/0/Vikram/abc.jpg",
    "clean/orgA/cityA/0/Vikram/abc.png",
  ]) {
    await assert.rejects(
      presignPhotoView(
        client,
        { bucket: "photos-bucket", cleanKey: badKey, expectedOrg: "orgA", expectedCity: "cityA" },
        signFn,
      ),
      isStatus(403),
      `Expected 403 for ${badKey}`,
    );
  }
});

test("canViewPhoto and assertPhotoAccess enforce tenant, site, ownership, and lot eligibility rules", () => {
  const scope = "orgA#cityA";
  const s = seed(scope);
  const now = Date.now();
  const miraClaim = s.claims.find((c) => c.user === "Mira")!;
  const riaClaim = s.claims.find((c) => c.user === "Ria")!;

  s.lots.push(
    {
      id: "LOT-ACT",
      scope,
      site: "0",
      item: "Blanket",
      size: "Any",
      warmth: 5,
      qty: 5,
      condition: "Good",
      status: "active",
      photo: "clean/orgA/cityA/0/Vikram/active.jpg",
      history: [],
    },
    {
      id: "LOT-ARC",
      scope,
      site: "0",
      item: "Blanket",
      size: "Any",
      warmth: 5,
      qty: 5,
      condition: "Good",
      status: "archived",
      photo: "clean/orgA/cityA/0/Vikram/archived.jpg",
      history: [],
    },
    {
      id: "LOT-WASH",
      scope,
      site: "0",
      item: "Blanket",
      size: "Any",
      warmth: 5,
      qty: 5,
      condition: "Needs wash",
      status: "active",
      photo: "clean/orgA/cityA/0/Vikram/wash.jpg",
      history: [],
    },
  );

  const phLot0: PhotoRecord = { id: "p1", scope, key: "clean/orgA/cityA/0/Vikram/active.jpg", kind: "lot", site: "0", owner: "Vikram", lot: "LOT-ACT", created: now };
  const phLot1: PhotoRecord = { id: "p2", scope, key: "clean/orgA/cityA/1/PM1/l1.jpg", kind: "lot", site: "1", owner: "PM1", lot: s.lots[1].id, created: now };
  const phLotArc: PhotoRecord = { id: "p3", scope, key: "clean/orgA/cityA/0/Vikram/archived.jpg", kind: "lot", site: "0", owner: "Vikram", lot: "LOT-ARC", created: now };
  const phLotWash: PhotoRecord = { id: "p4", scope, key: "clean/orgA/cityA/0/Vikram/wash.jpg", kind: "lot", site: "0", owner: "Vikram", lot: "LOT-WASH", created: now };
  const phDel3: PhotoRecord = { id: "p5", scope, key: "clean/orgA/cityA/3/Mira/d3.jpg", kind: "delivery", site: "3", owner: "Mira", claim: miraClaim.id, created: now };
  const phDel4: PhotoRecord = { id: "p6", scope, key: "clean/orgA/cityA/4/Ria/d4.jpg", kind: "delivery", site: "4", owner: "Ria", claim: riaClaim.id, created: now };

  const admin: Person = { scope, id: "Karthik", role: "admin", siteIds: [], status: "active" };
  const coord: Person = { scope, id: "Ananya", role: "coordinator", siteIds: [], status: "active" };
  const foreignAdmin: Person = { scope: "orgB#cityB", id: "Other", role: "admin", siteIds: [], status: "active" };
  const pm: Person = { scope, id: "Vikram", role: "point_manager", siteIds: ["0", "2"], status: "active" };
  const sh: Person = { scope, id: "Meera", role: "shelter_staff", siteIds: ["3", "6"], status: "active" };
  const dev: Person = { scope, id: "Dev", role: "volunteer", siteIds: [], status: "active" };
  const mira: Person = { scope, id: "Mira", role: "volunteer", siteIds: [], status: "active" };
  const sys: Person = { scope, id: "Scheduler", role: "system", status: "active" };

  // Privileged org access vs cross-tenant & system denial.
  assert.equal(canViewPhoto(admin, s, phDel4), true);
  assert.equal(canViewPhoto(coord, s, phLot1), true);
  assert.equal(canViewPhoto(foreignAdmin, s, phLot0), false);
  assert.throws(() => assertPhotoAccess(foreignAdmin, s, phLot0), isStatus(403));
  assert.equal(canViewPhoto(sys, s, phLot0), false);

  // Point manager: assigned site lot only.
  assert.equal(canViewPhoto(pm, s, phLot0), true);
  assert.equal(canViewPhoto(pm, s, phLot1), false);
  assert.equal(canViewPhoto(pm, s, phDel3), false);

  // Shelter staff: assigned shelter delivery only.
  assert.equal(canViewPhoto(sh, s, phDel3), true);
  assert.equal(canViewPhoto(sh, s, phDel4), false);
  assert.equal(canViewPhoto(sh, s, phLot0), false);

  // Volunteer: own delivery only, eligible active clean lot only (not archived or Needs wash).
  assert.equal(canViewPhoto(mira, s, phDel3), true);
  assert.equal(canViewPhoto(dev, s, phDel3), false);
  assert.throws(() => assertPhotoAccess(dev, s, phDel3), isStatus(403));
  assert.equal(canViewPhoto(dev, s, phLot0), true);
  assert.equal(canViewPhoto(dev, s, phLotArc), false);
  assert.equal(canViewPhoto(dev, s, phLotWash), false);
});
