import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
} from "../packages/weather-types.ts";
import {
  evaluateMatchWeather,
  getItemThermalPolicy,
} from "../packages/weather-policy.ts";
import { evaluateWeatherAlertTransitions } from "../backend/src/weather/alerts.ts";
import { mergeWeatherConfig } from "../backend/src/weather/service.ts";

function coldRecord(minTempC: number): ShelterWeatherRecord {
  const now = Date.now();
  return {
    id: "S3",
    scope: "demo#south_delhi",
    siteId: "3",
    requestedLocation: { lat: 28.524, lng: 77.216 },
    freshness: "fresh",
    providerStatus: "ok",
    lastSuccessAt: now,
    consecutiveFailures: 0,
    forecast: {
      requestedLocation: { lat: 28.524, lng: 77.216 },
      gridLocation: { lat: 28.51, lng: 77.21 },
      elevationM: 230,
      timezone: "Asia/Kolkata",
      timezoneAbbreviation: "IST",
      utcOffsetSeconds: 19800,
      generationTimeMs: 1,
      fetchedAt: now,
      forecastDays: 7,
      current: null,
      daily: [],
      hourly: [],
      overnightNights: [
        {
          nightDate: "2026-12-20",
          startTime: "2026-12-20T20:00",
          endTime: "2026-12-21T07:00",
          minTempC,
          minApparentC: minTempC - 1,
          maxWindKmh: 8,
          hoursBelowThreshold: 8,
          sampleCount: 11,
        },
      ],
      coldestOvernight: null,
      nullCount: 0,
    },
  };
}

test("weatherConfigSchema enforces exact boundary limits", () => {
  const base = DEFAULT_WEATHER_CONFIG;
  assert.equal(
    mergeWeatherConfig(base, { refreshIntervalMinutes: 60 }).refreshIntervalMinutes,
    60,
  );
  assert.equal(
    mergeWeatherConfig(base, { refreshIntervalMinutes: 1440, staleAfterMinutes: 1440 })
      .refreshIntervalMinutes,
    1440,
  );
  assert.throws(() => mergeWeatherConfig(base, { refreshIntervalMinutes: 59 }), /422|Invalid/);
  assert.throws(() => mergeWeatherConfig(base, { refreshIntervalMinutes: 1441 }), /422|Invalid/);
  assert.throws(() => mergeWeatherConfig(base, { staleAfterMinutes: 119 }), /422|Invalid/);
  assert.throws(() => mergeWeatherConfig(base, { staleAfterMinutes: 4321 }), /422|Invalid/);
  assert.throws(
    () =>
      mergeWeatherConfig(base, {
        refreshIntervalMinutes: 240,
        staleAfterMinutes: 180,
      }),
    /staleAfterMinutes/,
  );
  assert.equal(mergeWeatherConfig(base, { overnightStartHour: 17 }).overnightStartHour, 17);
  assert.equal(mergeWeatherConfig(base, { overnightStartHour: 23 }).overnightStartHour, 23);
  assert.throws(() => mergeWeatherConfig(base, { overnightStartHour: 16 }), /Invalid/);
  assert.equal(mergeWeatherConfig(base, { overnightEndHour: 4 }).overnightEndHour, 4);
  assert.equal(mergeWeatherConfig(base, { overnightEndHour: 11 }).overnightEndHour, 11);
  assert.throws(() => mergeWeatherConfig(base, { overnightEndHour: 3 }), /Invalid/);
  assert.throws(() => mergeWeatherConfig(base, { overnightEndHour: 12 }), /Invalid/);
  assert.throws(
    () =>
      mergeWeatherConfig(base, {
        coldThresholds: { ...base.coldThresholds, criticalMinC: 8, highMinC: 6, elevatedMinC: 10 },
      }),
    /critical <= high <= elevated/,
  );
});

test("item-category thermal policy keeps cold gate and differentiates score multipliers", () => {
  const cold = coldRecord(2);
  const cases: Array<[string, number]> = [
    ["Blanket", 12],
    ["Sleeping bag", 12],
    ["Jacket", 10],
    ["Sweater", 10],
    ["Cap", 4],
    ["Socks", 4],
  ];
  for (const [item, expectedBoost] of cases) {
    assert.equal(getItemThermalPolicy(item).applyColdGate, true);
    const blocked = evaluateMatchWeather(2, 1, false, cold, undefined, DEFAULT_WEATHER_CONFIG, item);
    assert.equal(blocked.eligible, false, `${item} warmth 2 must be gated at 2C`);
    const ok = evaluateMatchWeather(4, 1, false, cold, undefined, DEFAULT_WEATHER_CONFIG, item);
    assert.equal(ok.eligible, true);
    assert.equal(ok.scoreBoost, expectedBoost);
    const reroute = evaluateMatchWeather(2, 1, true, cold, undefined, DEFAULT_WEATHER_CONFIG, item);
    assert.equal(reroute.eligible, true, `${item} surplus reroute must bypass warmth gate`);
  }
});

test("weather alert transitions deduplicate, suppress within cooldown, update, and resolve", () => {
  const t0 = 1_700_000_000_000;
  const created = evaluateWeatherAlertTransitions({
    siteId: "3",
    siteName: "Asha Night Shelter",
    current: { riskLevel: "High", freshness: "fresh", lowestTempC: 5, coldExposureHours: 6 },
    now: t0,
  });
  const riskAlert = created.find((a) => a.kind === "risk_escalated");
  assert.ok(riskAlert);
  assert.equal(riskAlert.status, "active");

  // Repeat 1 hour later (within 6h cooldown) -> suppressed
  const suppressed = evaluateWeatherAlertTransitions({
    siteId: "3",
    siteName: "Asha Night Shelter",
    previous: { riskLevel: "High", freshness: "fresh", lowestTempC: 5, coldExposureHours: 6 },
    current: { riskLevel: "High", freshness: "fresh", lowestTempC: 5, coldExposureHours: 6 },
    existingAlerts: created,
    now: t0 + 60 * 60 * 1000,
  });
  assert.equal(suppressed.find((a) => a.kind === "risk_escalated")?.status, "suppressed");

  // Escalate severity within cooldown -> updated
  const escalated = evaluateWeatherAlertTransitions({
    siteId: "3",
    siteName: "Asha Night Shelter",
    previous: { riskLevel: "High", freshness: "fresh", lowestTempC: 5, coldExposureHours: 6 },
    current: { riskLevel: "Critical", freshness: "fresh", lowestTempC: 2.5, coldExposureHours: 8 },
    existingAlerts: created,
    now: t0 + 2 * 60 * 60 * 1000,
  });
  assert.equal(escalated.find((a) => a.kind === "risk_escalated")?.status, "updated");
  assert.equal(escalated.find((a) => a.kind === "cold_drop")?.status, "active");
  assert.equal(escalated.find((a) => a.kind === "exposure_rising")?.status, "active");

  // Return to Normal -> resolved
  const resolved = evaluateWeatherAlertTransitions({
    siteId: "3",
    siteName: "Asha Night Shelter",
    previous: { riskLevel: "Critical", freshness: "fresh", lowestTempC: 2.5, coldExposureHours: 8 },
    current: { riskLevel: "Normal", freshness: "fresh", lowestTempC: 14, coldExposureHours: 0 },
    existingAlerts: escalated,
    now: t0 + 12 * 60 * 60 * 1000,
  });
  assert.equal(resolved.find((a) => a.kind === "risk_escalated")?.status, "resolved");

  // Unavailable forecast always triggers alert
  const unavailable = evaluateWeatherAlertTransitions({
    siteId: "3",
    siteName: "Asha Night Shelter",
    current: { riskLevel: "Unknown", freshness: "unavailable", lowestTempC: null, coldExposureHours: 0 },
    now: t0,
  });
  assert.equal(unavailable.find((a) => a.kind === "forecast_unavailable")?.status, "active");
});
