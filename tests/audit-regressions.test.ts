import assert from "node:assert/strict";
import test from "node:test";
import jpeg from "jpeg-js";
import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
} from "../packages/weather-types.ts";
import {
  isWeatherRecordExpired,
  resolveShelterMinTemp,
  STALE_WEATHER_EXPIRY_MS,
} from "../packages/weather-policy.ts";
import {
  audit,
  clean,
  distance,
  effectiveNeedPriority,
  matches,
  normalizeState,
  resolveNeedPriority,
  stock,
  type Person,
  type State,
} from "../packages/shared.ts";
import { safeEqualHex, seed, change, hash } from "../backend/src/domain.ts";
import { projectState, projectUsers } from "../backend/src/projections.ts";
import { request, sweep, type DB, type Receipt } from "../backend/src/service.ts";
import { deleteRawPhoto, reencodePhotoToClean } from "../backend/src/uploads.ts";
import { listPublicCollectionCentres } from "../backend/src/public.ts";
import { sanitizeNextPath } from "../frontend/routes.ts";

function memoryDb(initial: State): { db: DB; getState: () => State } {
  let state = structuredClone(initial);
  const receipts = new Map<string, Receipt>();
  return {
    getState: () => state,
    db: {
      read: async () => structuredClone(state),
      receipt: async (_scope, k) => receipts.get(k),
      write: async (old, next, k, r) => {
        if (old.version !== state.version) {
          throw Object.assign(new Error("Concurrent update"), { status: 409 });
        }
        state = structuredClone(next);
        receipts.set(k, r);
      },
    },
  };
}

function makeWeather(siteId: string, minTempC: number, fetchedAt = Date.now(), freshness: ShelterWeatherRecord["freshness"] = "fresh"): ShelterWeatherRecord {
  const iso = new Date(fetchedAt).toISOString();
  const nextIso = new Date(fetchedAt + 8 * 3600_000).toISOString();
  const nightDate = nextIso.slice(0, 10);
  return {
    id: `weather#${siteId}`,
    scope: "demo",
    siteId,
    requestedLocation: { lat: 28.56, lng: 77.21 },
    freshness,
    providerStatus: "ok",
    lastSuccessAt: fetchedAt,
    consecutiveFailures: 0,
    forecast: {
      requestedLocation: { lat: 28.56, lng: 77.21 },
      gridLocation: { lat: 28.56, lng: 77.21 },
      elevationM: 216,
      timezone: "Asia/Kolkata",
      timezoneAbbreviation: "IST",
      utcOffsetSeconds: 19800,
      generationTimeMs: 1,
      fetchedAt,
      forecastDays: 7,
      current: null,
      daily: [
        { date: nightDate, tempMinC: minTempC, tempMaxC: minTempC + 10, apparentMinC: minTempC, apparentMaxC: minTempC + 10, weatherCode: 0, windSpeedMaxKmh: 5, windGustsMaxKmh: 8, precipitationProbMaxPct: 0 },
      ],
      hourly: [],
      overnightNights: [
        { nightDate, startTime: iso, endTime: nextIso, minTempC, minApparentC: minTempC, maxWindKmh: 5, hoursBelowThreshold: minTempC <= 10 ? 6 : 0, sampleCount: 8 },
      ],
      coldestOvernight: null,
      nullCount: 0,
    },
  };
}

test("Issue 4: Auto priority uses destination shelter weather over legacy s.low and sets 45m vs 90m claim expiry", () => {
  const now = Date.now();
  const s = seed("demo");
  s.low = 12; // warm global fallback
  const coldSite = s.sites[3];
  const warmSite = s.sites[4];
  s.needs.push(
    { id: "AUTO_COLD", scope: "demo", site: coldSite.id, item: "Blanket", size: "XL", warmth: 4, qty: 20, priority: "Auto", open: true, status: "open", hash: hash("AUTO_COLD2468"), history: [] },
    { id: "AUTO_WARM", scope: "demo", site: warmSite.id, item: "Blanket", size: "XL", warmth: 4, qty: 20, priority: "Auto", open: true, status: "open", hash: hash("AUTO_WARM2468"), history: [] },
    { id: "MANUAL_NORM", scope: "demo", site: coldSite.id, item: "Blanket", size: "XL", warmth: 4, qty: 10, priority: "Normal", open: true, status: "open", hash: hash("MANUAL_NORM2468"), history: [] },
  );
  const weatherMap = {
    [coldSite.id]: makeWeather(coldSite.id, 3, now),
    [warmSite.id]: makeWeather(warmSite.id, 15, now),
  };

  assert.equal(resolveNeedPriority("Auto", weatherMap[coldSite.id], s.low, DEFAULT_WEATHER_CONFIG), "Critical");
  assert.equal(resolveNeedPriority("Auto", weatherMap[warmSite.id], s.low, DEFAULT_WEATHER_CONFIG), "Normal");
  assert.equal(effectiveNeedPriority(s, s.needs.find((n) => n.id === "AUTO_COLD")!, weatherMap, DEFAULT_WEATHER_CONFIG), "Critical");
  assert.equal(effectiveNeedPriority(s, s.needs.find((n) => n.id === "AUTO_WARM")!, weatherMap, DEFAULT_WEATHER_CONFIG), "Normal");
  assert.equal(effectiveNeedPriority(s, s.needs.find((n) => n.id === "MANUAL_NORM")!, weatherMap, DEFAULT_WEATHER_CONFIG), "Normal");

  // Also test with cold global s.low = 2: warm shelter MUST stay Normal!
  s.low = 2;
  assert.equal(effectiveNeedPriority(s, s.needs.find((n) => n.id === "AUTO_WARM")!, weatherMap, DEFAULT_WEATHER_CONFIG), "Normal");

  // Claim expiry: Auto Critical (3C) gets 45m, Auto Normal (15C) gets 90m
  const volCold: Person = { id: "VolCold", role: "volunteer", scope: "demo", status: "active" };
  const volWarm: Person = { id: "VolWarm", role: "volunteer", scope: "demo", status: "active" };
  s.lots.push(
    { id: "LOT_AUTO", scope: "demo", site: s.sites[0].id, item: "Blanket", size: "XL", warmth: 5, condition: "New", qty: 10, status: "active", history: [] },
    { id: "LOT_AUTO_2", scope: "demo", site: s.sites[0].id, item: "Blanket", size: "XL", warmth: 5, condition: "New", qty: 10, status: "active", history: [] },
  );
  s.profiles.push({ id: "VolCold", vehicle: "Van" }, { id: "VolWarm", vehicle: "Van" });
  const rCold = change(s, volCold, { op: "claim", version: s.version, lot: "LOT_AUTO", need: "AUTO_COLD", qty: 10 }, now, { weatherMap, weatherConfig: DEFAULT_WEATHER_CONFIG });
  const cCold = rCold.s.claims.find((c) => c.need === "AUTO_COLD")!;
  assert.equal(cCold.expires, now + 45 * 60_000);

  const rWarm = change(rCold.s, volWarm, { op: "claim", version: rCold.s.version, lot: "LOT_AUTO_2", need: "AUTO_WARM", qty: 10 }, now, { weatherMap, weatherConfig: DEFAULT_WEATHER_CONFIG });
  const cWarm = rWarm.s.claims.find((c) => c.need === "AUTO_WARM")!;
  assert.equal(cWarm.expires, now + 90 * 60_000);
});

test("Weather 24h expiry guard applies even when freshness is 'fresh' (staleAfterMinutes > 1440)", () => {
  const now = Date.now();
  const old = now - STALE_WEATHER_EXPIRY_MS - 60_000;
  const rec = makeWeather("3", 2, old, "fresh");
  assert.equal(isWeatherRecordExpired(rec, now), true);
  assert.equal(resolveShelterMinTemp(rec, 1, now).minTempC, null);
});

test("Issue 5: batched sweep expires > 50 reserved claims cleanly without losing stock or touching Collected/En route", async () => {
  const s = seed("demo");
  const now = Date.now();
  const lot = { id: "BIGLOT", scope: "demo", site: s.sites[0].id, item: "Blanket" as const, size: "Any" as const, warmth: 5, condition: "New" as const, qty: 200, status: "active" as const, history: [] };
  const need = { id: "BIGNEED", scope: "demo", site: s.sites[3].id, item: "Blanket" as const, size: "Any" as const, warmth: 4, qty: 200, priority: "Normal" as const, open: true, status: "open" as const, hash: hash("BIGNEED2468"), history: [] };
  s.lots.push(lot);
  s.needs.push(need);
  for (let i = 0; i < 55; i++) {
    s.claims.push({
      id: `EXP_${i}`, scope: "demo", lot: "BIGLOT", need: "BIGNEED", user: "Dev", qty: 1,
      status: "Reserved", created: now - 120_000, expires: now - 10_000, surplus: 0,
    });
  }
  s.claims.push(
    { id: "KEPT_COL", scope: "demo", lot: "BIGLOT", need: "BIGNEED", user: "Dev", qty: 2, status: "Collected", created: now - 120_000, expires: now - 10_000, surplus: 0 },
    { id: "KEPT_ENR", scope: "demo", lot: "BIGLOT", need: "BIGNEED", user: "Dev", qty: 3, status: "En route", created: now - 120_000, expires: now - 10_000, surplus: 0 },
  );
  const { db, getState } = memoryDb(s);
  await sweep(db, "demo");
  const after = getState();
  assert.equal(after.claims.filter((c) => c.id.startsWith("EXP_") && c.status === "Expired").length, 55);
  assert.equal(after.claims.find((c) => c.id === "KEPT_COL")?.status, "Collected");
  assert.equal(after.claims.find((c) => c.id === "KEPT_ENR")?.status, "En route");
  assert.deepEqual(audit(after), []);
  // Idempotent repeated sweep
  const v = after.version;
  await sweep(db, "demo");
  assert.equal(getState().version, v);
});

test("Issue 6: normalizeState strips stale _stock/_demand and handles legacy partial caches safely", () => {
  const raw = {
    scope: "demo",
    version: 3,
    low: 5,
    sites: [{ id: "0", scope: "demo", name: "Hub", ward: "W", kind: "point", lat: 28.5, lng: 77.2 }],
    lots: [{ id: "L0", scope: "demo", site: "0", item: "Blanket", size: "Any", warmth: 4, condition: "New", qty: 10, _stock: { left: 999, reserved: 0, moving: 0, delivered: 0, incoming: 0, used: 0 } }],
    needs: [{ id: "N0", scope: "demo", site: "0", item: "Blanket", size: "Any", warmth: 4, qty: 5, priority: "Normal", open: true, hash: "abc", _demand: { gap: 999, reserved: 0, incoming: 0, delivered: 0, used: 0 } }],
    claims: [null, { id: "C0", scope: "demo", lot: "L0", need: "N0", user: "Dev", qty: 1, status: "Reserved", created: 0, expires: 1, surplus: 0 }],
    // profiles, users, invitations, events intentionally omitted
  } as unknown as Partial<State> & { scope: string };
  const norm = normalizeState(raw);
  assert.deepEqual(norm.profiles, []);
  assert.deepEqual(norm.users, []);
  assert.deepEqual(norm.invitations, []);
  assert.deepEqual(norm.events, []);
  assert.equal((norm.lots[0] as unknown as Record<string, unknown>)._stock, undefined);
  assert.equal((norm.needs[0] as unknown as Record<string, unknown>)._demand, undefined);
  assert.deepEqual(norm.sites[0].history, []);
  assert.deepEqual(norm.lots[0].history, []);
  assert.deepEqual(norm.needs[0].history, []);
  assert.equal(norm.claims.length, 1);
});

test("F1: release rejects Collected and En route claims (prevents phantom inventory)", () => {
  const s = seed("demo");
  const now = Date.now();
  const vol: Person = { id: "Dev", role: "volunteer", scope: "demo", status: "active" };
  const lot = s.lots.find((l) => l.item === "Blanket" && clean(l) && stock(s, l).left >= 2)!;
  const need = s.needs.find((n) => n.item === "Blanket" && n.open)!;
  const claimed = change(s, vol, { op: "claim", version: s.version, lot: lot.id, need: need.id, qty: 2 }, now).s;
  const claimId = claimed.claims.find((c) => !s.claims.some((old) => old.id === c.id))!.id;
  const picked = change(claimed, vol, { op: "pickup", version: claimed.version, claim: claimId, qty: 2 }, now).s;
  assert.throws(() => change(picked, vol, { op: "release", version: picked.version, claim: claimId }, now), /Picked-up claims cannot be released/);
  const enRoute = change(picked, vol, { op: "transit", version: picked.version, claim: claimId }, now).s;
  assert.throws(() => change(enRoute, vol, { op: "release", version: enRoute.version, claim: claimId }, now), /Picked-up claims cannot be released/);
});

test("F10: lot_update blocks changing size or lowering warmth while active claims exist", () => {
  const s = seed("demo");
  const now = Date.now();
  const pm: Person = { id: "Vikram", role: "point_manager", scope: "demo", siteIds: ["0", "2"], status: "active" };
  const vol: Person = { id: "Dev", role: "volunteer", scope: "demo", status: "active" };
  const lot = s.lots.find((l) => l.site === "0" && l.item === "Blanket" && clean(l) && stock(s, l).left >= 2)!;
  const need = s.needs.find((n) => n.item === "Blanket" && n.open)!;
  const claimed = change(s, vol, { op: "claim", version: s.version, lot: lot.id, need: need.id, qty: 1 }, now).s;
  assert.throws(() => change(claimed, pm, { op: "lot_update", version: claimed.version, lot: lot.id, size: "XL", reason: "Size fix" }, now), /size/i);
  assert.throws(() => change(claimed, pm, { op: "lot_update", version: claimed.version, lot: lot.id, warmth: Math.max(1, lot.warmth - 1), reason: "Warmth fix" }, now), /warmth/i);
});

test("Issue 2 & F14: coordinator sees own full phone/notes while other users' phones are redacted", () => {
  const s = seed("demo");
  s.profiles.push(
    { id: "Ananya", vehicle: "Car", displayName: "Ananya", phone: "9999900001", notes: "Lead notes" },
    { id: "Dev", vehicle: "Car", displayName: "Dev", phone: "9999900002", notes: "Private vol notes" },
  );
  s.users.push(
    { id: "Ananya", scope: "demo", email: "a@x.com", displayName: "Ananya", phone: "9999900001", role: "coordinator", siteIds: [], status: "active", createdAt: 1, updatedAt: 1, history: [] },
    { id: "Dev", scope: "demo", email: "d@x.com", displayName: "Dev", phone: "9999900002", role: "volunteer", siteIds: [], status: "active", createdAt: 1, updatedAt: 1, history: [] },
  );
  const coord: Person = { id: "Ananya", role: "coordinator", scope: "demo", status: "active" };
  const proj = projectState(s, coord);
  assert.equal(proj.profiles.find((p) => p.id === "Ananya")?.phone, "9999900001");
  assert.equal(proj.profiles.find((p) => p.id === "Ananya")?.notes, "Lead notes");
  assert.equal(proj.profiles.find((p) => p.id === "Dev")?.phone, undefined);
  assert.equal(proj.profiles.find((p) => p.id === "Dev")?.notes, undefined);
  const usersProj = projectUsers(s, coord);
  assert.equal(usersProj.users.find((u) => u.id === "Dev")?.phone, undefined);
});

test("F15, F11, F6, F19, distance, sanitizeNextPath, and public centres edge cases", async () => {
  // F15: safeEqualHex
  const h = hash("N02468");
  assert.equal(safeEqualHex(h, h), true);
  assert.equal(safeEqualHex(h, h.slice(0, -2) + "ff"), false);
  assert.equal(safeEqualHex(h, "short"), false);
  assert.equal(safeEqualHex(h, undefined), false);

  // F11: unknown GET /api/* returns 404
  const { db } = memoryDb(seed("demo"));
  const admin: Person = { id: "Karthik", role: "admin", scope: "demo", status: "active" };
  await assert.rejects(() => request(db, admin, "/api/does-not-exist"), { status: 404 });

  // distance returns Infinity (never NaN) and matches keeps finite score
  const s = seed("demo");
  const pBad = { ...s.sites[0], lat: Number.NaN, lng: 77 };
  assert.equal(distance(pBad, s.sites[1]), Infinity);
  s.sites[0].lat = 999; // invalid lat
  const m = matches(s, "Dev");
  assert.ok(m.every((row) => Number.isFinite(row.score)));

  // sanitizeNextPath hardening
  assert.equal(sanitizeNextPath("/apple"), "/app");
  assert.equal(sanitizeNextPath("/app\\evil"), "/app");
  assert.equal(sanitizeNextPath("//evil.com"), "/app");
  assert.equal(sanitizeNextPath("/app/profile?tab=1"), "/app/profile?tab=1");

  // public centres handles missing name/ward and out-of-range coords
  s.sites.push({ id: "BAD", scope: "demo", name: undefined as unknown as string, ward: undefined as unknown as string, kind: "point", status: "active", lat: 91, lng: -181, history: [] });
  const pub = listPublicCollectionCentres(s);
  const bad = pub.find((c) => c.id === "BAD");
  assert.equal(bad?.name, "");
  assert.equal(bad?.hasCoordinates, false);
  assert.equal(bad?.lat, null);

  // F6 & F19: reencodePhotoToClean with deleteRaw: false + separate deleteRawPhoto + NoSuchKey -> 404
  const rawJpg = jpeg.encode({ data: new Uint8Array(4 * 4 * 4).fill(180), width: 4, height: 4 }, 80).data;
  const cmds: string[] = [];
  const fakeS3 = {
    send: async (cmd: { constructor: { name: string }; input: { Key?: string } }) => {
      cmds.push(cmd.constructor.name);
      if (cmd.constructor.name === "GetObjectCommand") {
        if (cmd.input.Key?.includes("missing")) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
        return { ContentLength: rawJpg.byteLength, Body: { transformToByteArray: async () => rawJpg } };
      }
      return {};
    },
  };
  const out = await reencodePhotoToClean(fakeS3, { bucket: "b", rawKey: "raw/org/city/0/u1/p1.jpg", expectedOrg: "org", expectedCity: "city", expectedOwnerSub: "u1", deleteRaw: false });
  assert.equal(out.cleanKey, "clean/org/city/0/u1/p1.jpg");
  assert.ok(!cmds.includes("DeleteObjectCommand"));
  await deleteRawPhoto(fakeS3, "b", "raw/org/city/0/u1/p1.jpg");
  assert.ok(cmds.includes("DeleteObjectCommand"));
  await assert.rejects(() => reencodePhotoToClean(fakeS3, { bucket: "b", rawKey: "raw/org/city/0/u1/missing.jpg", expectedOrg: "org", expectedCity: "city", expectedOwnerSub: "u1" }), { status: 404 });
});

test("F16: invite_status blocks approving expired invites and stops coordinator rejecting admin volunteer invites", () => {
  const s = seed("demo");
  const now = Date.now();
  const admin: Person = { id: "Karthik", role: "admin", scope: "demo", status: "active" };
  const coord: Person = { id: "Ananya", role: "coordinator", scope: "demo", status: "active" };
  s.invitations.push(
    { id: "INV_EXP", scope: "demo", displayName: "Staff User", email: "x@y.com", role: "point_manager", siteIds: ["0"], status: "pending", tokenHash: hash("tok1"), createdBy: "Ananya", createdAt: now - 10_000, expiresAt: now - 1_000, history: [] },
    { id: "INV_ADM", scope: "demo", displayName: "Vol User", email: "v@y.com", role: "volunteer", siteIds: [], status: "approved", tokenHash: hash("tok2"), createdBy: "Karthik", createdAt: now - 10_000, expiresAt: now + 60_000, history: [] },
  );
  assert.throws(() => change(s, admin, { op: "invite_status", version: s.version, invitationId: "INV_EXP", inviteAction: "approve" }, now), /expired/i);
  assert.throws(() => change(s, coord, { op: "invite_status", version: s.version, invitationId: "INV_ADM", inviteAction: "reject" }, now), /only.*own|created|permission|not authorized|manage|cannot/i);
});
