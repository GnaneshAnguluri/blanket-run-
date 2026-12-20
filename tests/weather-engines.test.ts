import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WEATHER_CONFIG,
  type NormalizedWeather,
  type OvernightWindowSummary,
  type ShelterWeatherRecord,
} from "../packages/weather-types.ts";
import {
  audit,
  matches,
  normalizeState,
  resolveNeedPriority,
  type Claim,
  type Person,
  type State,
} from "../packages/shared.ts";
import { Problem, change, seed } from "../backend/src/domain.ts";
import { assessShelterColdRisk } from "../backend/src/weather/risk.ts";
import { calculateShelterBlanketDemand } from "../backend/src/weather/demand.ts";

const NOW = Date.UTC(2026, 11, 20, 6, 0, 0);

function makeRecord(opts: {
  siteId?: string;
  nightMins: number[];
  apparentOffset?: number;
  exposureHours?: number[];
  windKmh?: number;
  weatherCode?: number;
  freshness?: ShelterWeatherRecord["freshness"];
  lastSuccessAt?: number;
  nullCount?: number;
  dayMaxC?: number;
  sampleCount?: number;
}): ShelterWeatherRecord {
  const siteId = opts.siteId ?? "3";
  const overnightNights: OvernightWindowSummary[] = opts.nightMins.map((minT, i) => ({
    nightDate: `2026-12-${20 + i}`,
    startTime: `2026-12-${20 + i}T20:00`,
    endTime: `2026-12-${21 + i}T07:00`,
    minTempC: minT,
    minApparentC: minT + (opts.apparentOffset ?? 0),
    maxWindKmh: opts.windKmh ?? 10,
    hoursBelowThreshold: opts.exposureHours?.[i] ?? 0,
    sampleCount: opts.sampleCount ?? 12,
  }));
  const forecast: NormalizedWeather = {
    requestedLocation: { lat: 28.524, lng: 77.216 }, gridLocation: { lat: 28.5, lng: 77.25 },
    elevationM: 216, timezone: "Asia/Kolkata", timezoneAbbreviation: "IST",
    utcOffsetSeconds: 19800, generationTimeMs: 1.1, fetchedAt: opts.lastSuccessAt ?? NOW,
    forecastDays: opts.nightMins.length, current: null,
    daily: opts.nightMins.map((minT, i) => ({
      date: `2026-12-${20 + i}`, tempMinC: minT, tempMaxC: opts.dayMaxC ?? 22,
      apparentMinC: minT + (opts.apparentOffset ?? 0), apparentMaxC: 20,
      weatherCode: opts.weatherCode ?? 0, windSpeedMaxKmh: opts.windKmh ?? 10,
      windGustsMaxKmh: (opts.windKmh ?? 10) + 5, precipitationProbMaxPct: 0,
    })),
    hourly: [], overnightNights, coldestOvernight: overnightNights[0] ?? null, nullCount: opts.nullCount ?? 0,
  };
  return {
    id: siteId, scope: "Delhi", siteId, requestedLocation: { lat: 28.524, lng: 77.216 },
    forecast, freshness: opts.freshness ?? "fresh", providerStatus: "ok",
    lastSuccessAt: opts.lastSuccessAt ?? NOW, consecutiveFailures: 0,
  };
}

function makeBaseState(opts: { occupancy?: number; blanketQty?: number; needQty?: number } = {}): State {
  return normalizeState({
    scope: "Delhi",
    version: 0,
    low: 10,
    sites: [
      { id: "0", scope: "Delhi", name: "Point A", ward: "W1", kind: "point", lat: 28.55, lng: 77.20, status: "active" },
      {
        id: "3", scope: "Delhi", name: "Cold Shelter", ward: "Saket", kind: "shelter",
        lat: 28.524, lng: 77.216, status: "active", occupancy: opts.occupancy,
      },
      { id: "4", scope: "Delhi", name: "Warm Shelter", ward: "Kalkaji", kind: "shelter", lat: 28.544, lng: 77.256, status: "active" },
    ],
    lots: [
      { id: "L-BLK", scope: "Delhi", site: "0", item: "Blanket", size: "Any", warmth: 3, condition: "Good", qty: opts.blanketQty ?? 10, status: "active" },
      { id: "L-WARM", scope: "Delhi", site: "0", item: "Blanket", size: "Any", warmth: 5, condition: "Good", qty: 5, status: "active" },
      { id: "L-JKT", scope: "Delhi", site: "0", item: "Jacket", size: "Any", warmth: 5, condition: "Good", qty: 50, status: "active" },
      { id: "L-SWT", scope: "Delhi", site: "0", item: "Sweater", size: "Any", warmth: 5, condition: "Good", qty: 50, status: "active" },
      { id: "L-SLP", scope: "Delhi", site: "0", item: "Sleeping bag", size: "Any", warmth: 5, condition: "Good", qty: 50, status: "active" },
      { id: "L-SCK", scope: "Delhi", site: "0", item: "Socks", size: "Any", warmth: 5, condition: "Good", qty: 50, status: "active" },
      { id: "L-CAP", scope: "Delhi", site: "0", item: "Cap", size: "Any", warmth: 5, condition: "Good", qty: 50, status: "active" },
    ],
    needs: [
      { id: "N-BLK", scope: "Delhi", site: "3", item: "Blanket", size: "Any", warmth: 2, priority: "High", open: true, status: "open", qty: opts.needQty ?? 20 },
      { id: "N-WARM", scope: "Delhi", site: "4", item: "Blanket", size: "Any", warmth: 2, priority: "High", open: true, status: "open", qty: 20 },
      { id: "N-JKT", scope: "Delhi", site: "3", item: "Jacket", size: "Any", warmth: 2, priority: "Critical", open: true, status: "open", qty: 100 },
      { id: "N-SWT", scope: "Delhi", site: "3", item: "Sweater", size: "Any", warmth: 2, priority: "Critical", open: true, status: "open", qty: 100 },
      { id: "N-SLP", scope: "Delhi", site: "3", item: "Sleeping bag", size: "Any", warmth: 2, priority: "Critical", open: true, status: "open", qty: 100 },
      { id: "N-SCK", scope: "Delhi", site: "3", item: "Socks", size: "Any", warmth: 2, priority: "Critical", open: true, status: "open", qty: 100 },
      { id: "N-CAP", scope: "Delhi", site: "3", item: "Cap", size: "Any", warmth: 2, priority: "Critical", open: true, status: "open", qty: 100 },
    ],
    claims: [],
    profiles: [{ id: "Dev", vehicle: "Van" }],
  });
}

test("cold-risk classifies Normal, Elevated, High, Critical, Unknown and stale confidence", () => {
  assert.equal(assessShelterColdRisk(makeRecord({ nightMins: [16, 17] }), DEFAULT_WEATHER_CONFIG, NOW).level, "Normal");
  assert.equal(assessShelterColdRisk(makeRecord({ nightMins: [16, 17] }), DEFAULT_WEATHER_CONFIG, NOW).confidence, "high");
  assert.equal(assessShelterColdRisk(makeRecord({ nightMins: [9, 10], exposureHours: [1, 1] }), DEFAULT_WEATHER_CONFIG, NOW).level, "Elevated");
  assert.equal(assessShelterColdRisk(makeRecord({ nightMins: [5.5, 6.5] }), DEFAULT_WEATHER_CONFIG, NOW).level, "High");
  assert.equal(assessShelterColdRisk(makeRecord({ nightMins: [3.5, 5], exposureHours: [4, 2] }), DEFAULT_WEATHER_CONFIG, NOW).level, "Critical");

  assert.equal(assessShelterColdRisk(undefined, DEFAULT_WEATHER_CONFIG, NOW).level, "Unknown");
  const unavail = { ...makeRecord({ nightMins: [2] }), freshness: "unavailable" as const, forecast: undefined };
  assert.equal(assessShelterColdRisk(unavail, DEFAULT_WEATHER_CONFIG, NOW).level, "Unknown");
  const invalid = { ...makeRecord({ nightMins: [2] }), freshness: "invalid" as const };
  assert.equal(assessShelterColdRisk(invalid, DEFAULT_WEATHER_CONFIG, NOW).level, "Unknown");
  const expired = makeRecord({ nightMins: [2], freshness: "stale", lastSuccessAt: NOW - 25 * 3600_000 });
  const expRisk = assessShelterColdRisk(expired, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(expRisk.level, "Unknown");
  assert.equal(expRisk.dataQuality, "stale");

  const freshStale = makeRecord({ nightMins: [5.5, 6], freshness: "stale", lastSuccessAt: NOW - 8 * 3600_000 });
  const staleRisk = assessShelterColdRisk(freshStale, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(staleRisk.level, "High");
  assert.equal(staleRisk.confidence, "low");
});

test("cold-risk accounts for overnight vs warm day, apparent temp cap, exposure, trend, wind and weather code", () => {
  const coldNightWarmDay = assessShelterColdRisk(
    makeRecord({ nightMins: [3.8, 6], dayMaxC: 25, exposureHours: [3, 0] }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(coldNightWarmDay.lowestTempC, 3.8);
  assert.equal(coldNightWarmDay.level, "Critical");

  // Apparent 8C colder -> delta*4=32 capped at +15 (no double-counting); 4h exposure=+4; base=22 -> 41
  const feelsLike = assessShelterColdRisk(
    makeRecord({ nightMins: [8, 9], apparentOffset: -8, exposureHours: [2, 2] }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(feelsLike.score, 41);
  assert.ok(feelsLike.factors.some((f) => f.includes("capped at 15")));

  const cappedExposure = assessShelterColdRisk(
    makeRecord({ nightMins: [11, 12], exposureHours: [10, 10] }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(cappedExposure.score, 25); // 10 base + 15 capped exposure

  const cooling = assessShelterColdRisk(
    makeRecord({ nightMins: [12, 12, 9, 9, 9] }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  const warming = assessShelterColdRisk(
    makeRecord({ nightMins: [12, 12, 15, 16, 16] }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(cooling.score - warming.score, 5);
  assert.ok(cooling.factors.some((f) => f.includes("cooling trend")));
  assert.ok(warming.factors.some((f) => f.includes("warming trend")));

  const windy = assessShelterColdRisk(
    makeRecord({ nightMins: [12, 12], windKmh: 25 }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(windy.score, 15);
  assert.ok(windy.factors.some((f) => f.includes("supporting chill context")));

  const stormWarm = assessShelterColdRisk(
    makeRecord({ nightMins: [18, 19], weatherCode: 95 }),
    DEFAULT_WEATHER_CONFIG,
    NOW,
  );
  assert.equal(stormWarm.level, "Normal");
  assert.ok(stormWarm.factors.some((f) => f.includes("supporting context only")));
});

test("blanket demand handles stock, pipeline, occupancy, exposure bonus, Unknown and ignores non-blanket items", () => {
  const s = makeBaseState({ occupancy: 40, blanketQty: 50, needQty: 20 });
  s.claims.push(
    { id: "C1", scope: "Delhi", lot: "L-BLK", need: "N-BLK", user: "Dev", qty: 5, status: "Reserved", surplus: 0, created: NOW, expires: NOW + 3600_000 },
    { id: "C2", scope: "Delhi", lot: "L-BLK", need: "N-BLK", user: "Dev", qty: 4, status: "Delivered", surplus: 0, created: NOW, expires: NOW + 3600_000 },
    { id: "C3", scope: "Delhi", lot: "L-BLK", need: "N-BLK", user: "Dev", qty: 3, status: "En route", surplus: 0, created: NOW, expires: NOW + 3600_000 },
  );
  const shelter = s.sites.find((x) => x.id === "3")!;
  const critRisk = assessShelterColdRisk(makeRecord({ nightMins: [3, 4], exposureHours: [4, 4] }), DEFAULT_WEATHER_CONFIG, NOW);
  const rec = calculateShelterBlanketDemand(shelter, s, critRisk, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(rec.item, "Blanket");
  assert.equal(rec.currentUsableStock, 43); // (50 - 12) + 5 from L-WARM, ignores Jacket/Sweater/etc.
  assert.equal(rec.approvedDemand, 20); // ignores non-blanket needs
  assert.equal(rec.reservedStock, 5);
  assert.equal(rec.incomingStock, 8);
  assert.equal(rec.deliveredStock, 4);
  assert.equal(rec.currentShortage, 8);
  // target = 40 + 40 + ceil(40*0.15=6) = 86; pipeline (4 + 8 + 8) = 20 -> extra = 66
  assert.equal(rec.forecastAdditionalDemand, 66);
  assert.equal(rec.suggestedAdditional, 66);

  const adequateState = makeBaseState({ occupancy: 10, blanketQty: 100, needQty: 25 });
  const normRisk = assessShelterColdRisk(makeRecord({ nightMins: [16, 17] }), DEFAULT_WEATHER_CONFIG, NOW);
  const adequate = calculateShelterBlanketDemand(adequateState.sites[1], adequateState, normRisk, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(adequate.currentUsableStock, 105);
  assert.equal(adequate.forecastAdditionalDemand, 0);

  const noOccState = makeBaseState({ occupancy: undefined, blanketQty: 4, needQty: 20 });
  const noOcc = calculateShelterBlanketDemand(noOccState.sites[1], noOccState, critRisk, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(noOcc.occupancy, null);
  assert.equal(noOcc.forecastAdditionalDemand, 0);
  assert.ok(noOcc.reasons.some((r) => r.includes("Occupancy count not configured")));

  const unkRisk = assessShelterColdRisk(undefined, DEFAULT_WEATHER_CONFIG, NOW);
  const unk = calculateShelterBlanketDemand(shelter, s, unkRisk, DEFAULT_WEATHER_CONFIG, NOW);
  assert.equal(unk.forecastAdditionalDemand, 0);
});

test("matching enforces shelter-specific cold gate, boost, reroute bypass, legacy fallback and audit invariants", () => {
  const s = makeBaseState({ blanketQty: 10, needQty: 20 });
  const weatherMap: Record<string, ShelterWeatherRecord> = {
    "3": makeRecord({ siteId: "3", nightMins: [3, 4] }),
    "4": makeRecord({ siteId: "4", nightMins: [12, 13] }),
  };

  // Low-warmth lot (3) blocked for cold shelter (3) but allowed for warm shelter (4)
  const lowMatches = matches(s, "Dev", undefined, weatherMap).filter((m) => m.l.id === "L-BLK");
  assert.deepEqual(lowMatches.map((m) => m.n.site), ["4"]);
  assert.ok(lowMatches[0].weatherExplanation?.includes("12.0C"));

  // Warm lot (5) gets +15 scoreBoost at cold shelter (<= 6C) and beats warm shelter
  const warmMatches = matches(s, "Dev", undefined, weatherMap).filter((m) => m.l.id === "L-WARM");
  assert.equal(warmMatches[0].n.site, "3");
  assert.equal(warmMatches[0].weatherTempC, 3);
  assert.ok(warmMatches[0].score > warmMatches[1].score + 10);
  assert.ok(warmMatches[0].weatherExplanation?.includes("+15"));

  // Picked-up surplus reroute bypasses cold gate even when lot warmth < 4
  const redirect: Claim = {
    id: "C-SUR", scope: "Delhi", lot: "L-BLK", need: "N-WARM", user: "Dev",
    qty: 6, surplus: 6, status: "En route", created: NOW, expires: NOW + 3600_000,
  };
  const rerouteMatches = matches(s, "Dev", redirect, weatherMap);
  assert.equal(rerouteMatches.length, 1);
  assert.equal(rerouteMatches[0].n.site, "3");
  assert.ok(rerouteMatches[0].weatherExplanation?.includes("bypasses warmth gate"));

  // Legacy s.low fallback applies ONLY when no shelter-specific record exists
  const legacyState = normalizeState({ ...s, low: 2 });
  assert.equal(matches(legacyState, "Dev").filter((m) => m.l.id === "L-BLK").length, 0);
  const unavailOnly: Record<string, ShelterWeatherRecord> = {
    "3": { ...makeRecord({ siteId: "3", nightMins: [2] }), freshness: "unavailable", forecast: undefined },
  };
  const fallbackRes = matches(legacyState, "Dev", undefined, unavailOnly).filter((m) => m.l.id === "L-BLK");
  assert.deepEqual(fallbackRes.map((m) => m.n.site), ["3"]); // does NOT fall back to s.low=2 for site 3

  // change() enforces cold gate and preserves audit invariants
  const base = seed("Delhi");
  const dev: Person = { id: "Dev", role: "volunteer", scope: "Delhi" };
  const coldMap = { "3": makeRecord({ siteId: "3", nightMins: [3, 4] }) };
  const lowLot = base.lots.find((l) => l.item === "Blanket" && l.condition === "Good")!;
  lowLot.warmth = 3;
  const targetNeed = base.needs.find((n) => n.item === "Blanket" && n.site === "3")!;
  assert.throws(
    () => change(base, dev, { op: "claim", version: base.version, lot: lowLot.id, need: targetNeed.id }, NOW, { weatherMap: coldMap }),
    (err: unknown) => err instanceof Problem && err.status === 409,
  );
  lowLot.warmth = 5;
  const okClaim = change(base, dev, { op: "claim", version: base.version, lot: lowLot.id, need: targetNeed.id }, NOW, { weatherMap: coldMap });
  assert.deepEqual(audit(okClaim.s), []);
});

test("Auto priority resolves from shelter weather thresholds, keeps manual overrides, and scores matches dynamically", () => {
  const criticalWx = makeRecord({ siteId: "3", nightMins: [3.5, 5] });
  const highWx = makeRecord({ siteId: "3", nightMins: [5.5, 7] });
  const warmWx = makeRecord({ siteId: "3", nightMins: [12, 14] });

  assert.equal(resolveNeedPriority("Auto", criticalWx), "Critical");
  assert.equal(resolveNeedPriority("Auto", highWx), "High");
  assert.equal(resolveNeedPriority("Auto", warmWx), "Normal");
  assert.equal(resolveNeedPriority("Auto", undefined), "Normal");
  assert.equal(resolveNeedPriority("Normal", criticalWx), "Normal");
  assert.equal(resolveNeedPriority("Critical", warmWx), "Critical");
  assert.equal(resolveNeedPriority("Auto", undefined, 4), "Critical");
  assert.equal(resolveNeedPriority("Auto", undefined, 6), "High");
  assert.equal(resolveNeedPriority("Auto", undefined, 10), "Normal");

  const base = seed("Delhi");
  const staff: Person = { id: "Meera", role: "shelter_staff", scope: "Delhi", siteIds: ["3"] };
  const created = change(
    base,
    staff,
    { op: "need", version: base.version, site: "3", item: "Blanket", size: "Any", warmth: 4, qty: 20, priority: "Auto" },
    NOW,
  );
  const autoNeed = created.s.needs.find((n) => n.priority === "Auto")!;
  assert.ok(autoNeed);

  const warmMatches = matches(created.s, "Dev", undefined, { "3": warmWx }).filter((m) => m.n.id === autoNeed.id);
  const coldMatches = matches(created.s, "Dev", undefined, { "3": criticalWx }).filter((m) => m.n.id === autoNeed.id);
  assert.ok(coldMatches.length > 0 && warmMatches.length > 0);
  // Critical auto-priority (+200 vs 0) + cold score boost should decisively outrank warm Auto match
  assert.ok(coldMatches[0].score >= warmMatches[0].score + 200);
});
