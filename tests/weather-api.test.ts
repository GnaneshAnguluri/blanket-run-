import test from "node:test";
import assert from "node:assert/strict";
import { GetCommand, PutCommand, QueryCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { DEFAULT_WEATHER_CONFIG, type ShelterWeatherRecord } from "../packages/weather-types.ts";
import { type Person, type State } from "../packages/shared.ts";
import { Problem, seed } from "../backend/src/domain.ts";
import { OpenMeteoClient } from "../backend/src/weather/client.ts";
import { DynamoWeatherStore } from "../backend/src/weather/dynamo-store.ts";
import { MemoryWeatherStore, computeFreshness, refreshOrgWeather } from "../backend/src/weather/persistence.ts";
import { buildOrgWeatherSummary } from "../backend/src/weather/service.ts";
import { dispatchWeatherRoute } from "../backend/src/weather/http.ts";

const NOW = Date.UTC(2026, 11, 20, 6, 0, 0);

function makePayload(minTempC = 3.5) {
  const dailyTime = Array.from({ length: 7 }, (_, i) => `2026-12-${String(20 + i).padStart(2, "0")}`);
  const hourlyTime: string[] = [];
  const hourlyTemp: number[] = [];
  for (const d of dailyTime) {
    for (let h = 0; h < 24; h++) {
      hourlyTime.push(`${d}T${String(h).padStart(2, "0")}:00`);
      hourlyTemp.push(h >= 20 || h <= 7 ? minTempC : 18);
    }
  }
  const hl = hourlyTime.length;
  return {
    latitude: 28.5, longitude: 77.25, elevation: 216, generationtime_ms: 1.0,
    utc_offset_seconds: 19800, timezone: "Asia/Kolkata", timezone_abbreviation: "IST",
    current_units: { time: "iso8601", interval: "seconds", temperature_2m: "°C", apparent_temperature: "°C", relative_humidity_2m: "%", wind_speed_10m: "km/h", weather_code: "wmo code" },
    current: { time: "2026-12-20T11:30", interval: 900, temperature_2m: 16, apparent_temperature: 15, relative_humidity_2m: 50, wind_speed_10m: 8, weather_code: 0 },
    daily_units: { time: "iso8601", temperature_2m_min: "°C", temperature_2m_max: "°C", apparent_temperature_min: "°C", apparent_temperature_max: "°C", weather_code: "wmo code", wind_speed_10m_max: "km/h", wind_gusts_10m_max: "km/h", precipitation_probability_max: "%" },
    daily: {
      time: dailyTime, temperature_2m_min: dailyTime.map(() => minTempC), temperature_2m_max: dailyTime.map(() => 20),
      apparent_temperature_min: dailyTime.map(() => minTempC - 1), apparent_temperature_max: dailyTime.map(() => 18),
      weather_code: dailyTime.map(() => 2), wind_speed_10m_max: dailyTime.map(() => 12),
      wind_gusts_10m_max: dailyTime.map(() => 20), precipitation_probability_max: dailyTime.map(() => 5),
    },
    hourly_units: { time: "iso8601", temperature_2m: "°C", apparent_temperature: "°C", relative_humidity_2m: "%", dew_point_2m: "°C", wind_speed_10m: "km/h", weather_code: "wmo code" },
    hourly: {
      time: hourlyTime, temperature_2m: hourlyTemp, apparent_temperature: hourlyTemp.map((t) => t - 1),
      relative_humidity_2m: Array(hl).fill(55), dew_point_2m: Array(hl).fill(2),
      wind_speed_10m: Array(hl).fill(8), weather_code: Array(hl).fill(0),
    },
  };
}

function makeClient(fetchImpl: typeof fetch, now = NOW) {
  return new OpenMeteoClient({
    fetchImpl, sleepImpl: async () => {}, randomImpl: () => 0.5, nowImpl: () => now, maxRetries: 1, baseBackoffMs: 1,
  });
}

const okJson = (minT = 3.5) => new Response(JSON.stringify(makePayload(minT)), { status: 200 });

test("refreshOrgWeather deduplicates, reuses grid cache, skips recent, flags missing coords", async () => {
  const s = seed("Delhi");
  s.sites = s.sites.slice(0, 6);
  s.sites[3].lat = 28.521; s.sites[3].lng = 77.211;
  s.sites[4].lat = 28.528; s.sites[4].lng = 77.218; // same 0.02 grid bucket as site 3
  s.sites[5].lat = Number.NaN; s.sites[5].lng = 77.217; // invalid coords
  const store = new MemoryWeatherStore();
  let calls = 0;
  const client = makeClient(async () => { calls += 1; return okJson(4); });

  const r1 = await refreshOrgWeather({ scope: "Delhi", sites: s.sites, store, client, now: NOW });
  assert.equal(calls, 1);
  assert.deepEqual(r1, { scope: "Delhi", total: 3, fetched: 1, cacheHits: 0, dedupSaved: 1, skipped: 0, failed: 0, missingCoords: 1 });
  const bad = await store.getShelterWeather("Delhi", "5");
  assert.equal(bad?.freshness, "unavailable");
  assert.equal(bad?.providerStatus, "missing_coords");

  // Within refreshIntervalMinutes -> skipped without fetching
  const r2 = await refreshOrgWeather({ scope: "Delhi", sites: s.sites, store, client, now: NOW + 60_000 });
  assert.equal(r2.skipped, 2);
  assert.equal(r2.missingCoords, 1);
  assert.equal(calls, 1);

  // Forced manual refresh bypasses store.getGridCache and fetches fresh data once, deduping the second shelter in-run
  const r3 = await refreshOrgWeather({ scope: "Delhi", sites: s.sites, store, client, now: NOW + 60_000, force: true });
  assert.equal(r3.fetched, 1);
  assert.equal(r3.cacheHits, 0);
  assert.equal(r3.dedupSaved, 1);
  assert.equal(calls, 2);
});

test("refreshOrgWeather preserves good forecast on error or invalid payload and tracks staleness", async () => {
  const s = seed("Delhi");
  const target = [s.sites[3]];
  const store = new MemoryWeatherStore();
  await refreshOrgWeather({ scope: "Delhi", sites: target, store, client: makeClient(async () => okJson(3)), now: NOW });
  const initial = await store.getShelterWeather("Delhi", "3");
  assert.ok(initial?.forecast);
  // Simulate grid cache TTL expiration so the provider is actually called
  store.getGridCache = async () => undefined;

  // Provider 500 error preserves previous valid forecast and increments consecutiveFailures
  const later1 = NOW + 4 * 3600_000;
  await refreshOrgWeather({
    scope: "Delhi", sites: target, store, now: later1, force: true,
    client: makeClient(async () => new Response("down", { status: 500 }), later1),
  });
  const afterErr = await store.getShelterWeather("Delhi", "3");
  assert.deepEqual(afterErr?.forecast, initial?.forecast);
  assert.equal(afterErr?.lastSuccessAt, NOW);
  assert.equal(afterErr?.consecutiveFailures, 1);
  assert.equal(afterErr?.providerStatus, "error");
  assert.equal(afterErr?.freshness, "fresh");

  // Malformed/invalid JSON also preserves good data and increments consecutiveFailures to 2
  const later2 = NOW + 7 * 3600_000;
  await refreshOrgWeather({
    scope: "Delhi", sites: target, store, now: later2, force: true,
    client: makeClient(async () => new Response("{invalid", { status: 200 }), later2),
  });
  const afterBad = await store.getShelterWeather("Delhi", "3");
  assert.deepEqual(afterBad?.forecast, initial?.forecast);
  assert.equal(afterBad?.lastSuccessAt, NOW);
  assert.equal(afterBad?.consecutiveFailures, 2);
  assert.equal(afterBad?.providerStatus, "invalid_response");
  assert.equal(afterBad?.freshness, "stale");
  assert.equal(computeFreshness(initial!, DEFAULT_WEATHER_CONFIG, NOW + 7 * 3600_000), "stale");
});

test("DynamoWeatherStore uses single-table keys, paginated QueryCommand, TTL and zero scans or meta writes", async () => {
  const sent: unknown[] = [];
  let page = 0;
  const mockDdb = {
    send: async (cmd: unknown) => {
      sent.push(cmd);
      if (cmd instanceof QueryCommand) {
        page += 1;
        return page === 1
          ? { Items: [{ data: { id: "3", scope: "Delhi", siteId: "3" } }], LastEvaluatedKey: { pk: "Delhi", sk: "weather#3" } }
          : { Items: [{ data: { id: "4", scope: "Delhi", siteId: "4" } }] };
      }
      if (cmd instanceof GetCommand) {
        const key = cmd.input.Key as { pk: string; sk: string };
        if (key.pk === "wcache" && key.sk === "expired") {
          return { Item: { pk: "wcache", sk: "expired", data: { fetchedAt: 1 }, ttl: 10 } };
        }
        return { Item: { data: { id: "3", scope: "Delhi", siteId: "3" } } };
      }
      return {};
    },
  } as unknown as DynamoDBDocumentClient;

  const store = new DynamoWeatherStore(mockDdb, "BlanketRun");
  const rec: ShelterWeatherRecord = {
    id: "3", scope: "Delhi", siteId: "3", requestedLocation: null,
    freshness: "unavailable", providerStatus: "error", consecutiveFailures: 0,
  };
  await store.putShelterWeather(rec);
  await store.putWeatherConfig("Delhi", DEFAULT_WEATHER_CONFIG);
  await store.putGridCache("28.52:77.22:7d", { fetchedAt: NOW } as never, 1800);
  const listed = await store.listOrgWeather("Delhi");
  assert.equal(listed.length, 2);
  assert.equal(await store.getGridCache("expired"), undefined);

  for (const cmd of sent) {
    assert.ok(cmd instanceof GetCommand || cmd instanceof PutCommand || cmd instanceof QueryCommand);
    const input = (cmd as { input: Record<string, unknown> }).input;
    const key = (input.Key ?? input.Item) as { pk?: string; sk?: string } | undefined;
    assert.notEqual(key?.sk, "meta");
  }
  const puts = sent.filter((c): c is PutCommand => c instanceof PutCommand);
  assert.equal(puts[0].input.Item?.pk, "Delhi");
  assert.equal(puts[0].input.Item?.sk, "weather#3");
  assert.equal(puts[1].input.Item?.pk, "Delhi");
  assert.equal(puts[1].input.Item?.sk, "wcfg");
  assert.equal(puts[2].input.Item?.pk, "wcache");
  assert.equal(puts[2].input.Item?.sk, "28.52:77.22:7d");
  assert.equal(typeof puts[2].input.Item?.ttl, "number");

  const queries = sent.filter((c): c is QueryCommand => c instanceof QueryCommand);
  assert.equal(queries.length, 2);
  assert.equal(queries[0].input.KeyConditionExpression, "pk = :p AND begins_with(sk, :s)");
  assert.equal(queries[0].input.ExpressionAttributeValues?.[":s"], "weather#");
  assert.deepEqual(queries[1].input.ExclusiveStartKey, { pk: "Delhi", sk: "weather#3" });
});

async function seedWeatherBoard(): Promise<{ s: State; store: MemoryWeatherStore; client: OpenMeteoClient }> {
  const s = seed("Delhi");
  s.sites[6].status = "inactive"; // Savera Home inactive; visible only to admin and assigned Meera
  const store = new MemoryWeatherStore();
  const temps: Record<string, number> = { "3": 3, "4": 5.5, "5": 9, "6": 17 };
  for (const sid of ["3", "4", "5", "6"]) {
    const site = s.sites.find((x) => x.id === sid)!;
    const client = makeClient(async () => okJson(temps[sid]));
    await refreshOrgWeather({ scope: "Delhi", sites: [site], store, client, now: NOW });
  }
  return { s, store, client: makeClient(async () => okJson(3)) };
}

test("dispatchWeatherRoute enforces tenant isolation, RBAC matrix, redaction and config bounds", async () => {
  const { s, store, client } = await seedWeatherBoard();
  const admin: Person = { id: "Karthik", role: "admin", scope: "Delhi" };
  const coord: Person = { id: "Ananya", role: "coordinator", scope: "Delhi" };
  const staff: Person = { id: "Meera", role: "shelter_staff", scope: "Delhi", siteIds: ["3", "6"] };
  const pm: Person = { id: "Vikram", role: "point_manager", scope: "Delhi", siteIds: ["0", "2"] };
  const vol: Person = { id: "Dev", role: "volunteer", scope: "Delhi" };
  const sys: Person = { id: "System", role: "system", scope: "Delhi" };
  const orgBAdmin: Person = { id: "Other", role: "admin", scope: "Mumbai" };
  const deny403 = (e: unknown) => e instanceof Problem && e.status === 403;

  // Cross-org denied across all endpoints
  for (const [path, method] of [["/api/weather", "GET"], ["/api/weather/refresh", "POST"], ["/api/weather/config", "POST"]]) {
    await assert.rejects(dispatchWeatherRoute({ path, method, s, p: orgBAdmin, store, client }), deny403);
  }

  // Admin: all shelters (incl. inactive), config, metrics; allowed refresh & config
  const adminRes = await dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: admin, store, client });
  const adminSum = adminRes?.summary as Awaited<ReturnType<typeof buildOrgWeatherSummary>>;
  assert.equal(adminSum.shelters.length, 4);
  assert.ok(adminSum.config);
  assert.ok(adminSum.metrics);
  assert.equal((await dispatchWeatherRoute({ path: "/api/weather/refresh", method: "POST", s, p: admin, store, client }))?.status, 200);
  const cfgOk = await dispatchWeatherRoute({ path: "/api/weather/config", method: "POST", s, p: admin, body: { forecastDays: 5 }, store, client });
  assert.equal(cfgOk?.status, 200);

  // Invalid config bounds -> 422
  const err422 = (e: unknown) => e instanceof Problem && e.status === 422;
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/config", method: "POST", s, p: admin, body: { forecastDays: 99 }, store, client }), err422);
  await assert.rejects(
    dispatchWeatherRoute({
      path: "/api/weather/config", method: "POST", s, p: admin,
      body: { coldThresholds: { criticalMinC: 9, highMinC: 6 } }, store, client,
    }),
    err422,
  );

  // Coordinator: active shelters sorted by severity, no config/metrics, denied refresh & config
  const coordSum = (await dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: coord, store, client }))?.summary as Awaited<ReturnType<typeof buildOrgWeatherSummary>>;
  assert.deepEqual(coordSum.shelters.map((x) => x.siteId), ["3", "4", "5"]);
  assert.deepEqual(coordSum.shelters.map((x) => x.risk.level), ["Critical", "High", "Elevated"]);
  assert.equal(coordSum.config, undefined);
  assert.equal(coordSum.metrics, undefined);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/refresh", method: "POST", s, p: coord, store, client }), deny403);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/config", method: "POST", s, p: coord, body: { forecastDays: 5 }, store, client }), deny403);

  // Shelter staff (Meera): assigned shelters 3 & 6 only, not 4 & 5; denied refresh & config
  const staffSum = (await dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: staff, store, client }))?.summary as Awaited<ReturnType<typeof buildOrgWeatherSummary>>;
  assert.deepEqual(staffSum.shelters.map((x) => x.siteId).sort(), ["3", "6"]);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/refresh", method: "POST", s, p: staff, store, client }), deny403);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/config", method: "POST", s, p: staff, body: { forecastDays: 5 }, store, client }), deny403);

  // Point manager: redacted minimal summary; denied refresh & config
  const pmSum = (await dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: pm, store, client }))?.summary as Awaited<ReturnType<typeof buildOrgWeatherSummary>>;
  assert.ok(pmSum.shelters.length > 0);
  for (const sh of pmSum.shelters) {
    assert.equal(sh.weather.forecast, undefined);
    assert.equal(sh.weather.requestedLocation, null);
    assert.equal(sh.weather.lastError, undefined);
    assert.equal(sh.weather.consecutiveFailures, 0);
    assert.equal(sh.recommendation.occupancy, null);
  }
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/refresh", method: "POST", s, p: pm, store, client }), deny403);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather/config", method: "POST", s, p: pm, body: { forecastDays: 5 }, store, client }), deny403);

  // Volunteer & system denied GET /api/weather
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: vol, store, client }), deny403);
  await assert.rejects(dispatchWeatherRoute({ path: "/api/weather", method: "GET", s, p: sys, store, client }), deny403);
});
