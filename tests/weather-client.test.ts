import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WEATHER_CONFIG, OPEN_METEO_ENDPOINT, type WeatherConfig } from "../packages/weather-types.ts";
import { OpenMeteoClient, buildForecastUrl, parseRetryAfterMs } from "../backend/src/weather/client.ts";
import { analyzeOvernightWindows, celsiusToFahrenheit, kmhToMs, roundGridCoord } from "../backend/src/weather/normalize.ts";
import { WeatherError, validateOpenMeteoPayload } from "../backend/src/weather/validate.ts";

const NOW = Date.UTC(2026, 11, 20, 6, 0, 0);
const pad2 = (n: number) => String(n).padStart(2, "0");

function makeDelhiPayload(opts: { days?: number; baseMinC?: number; baseApparentC?: number; hourlyTemp?: (day: number, hour: number) => number | null } = {}) {
  const days = opts.days ?? 7;
  const start = Date.UTC(2026, 11, 20);
  const dailyTime: string[] = [];
  const hourlyTime: string[] = [];
  const hourlyTemp: (number | null)[] = [];
  const hourlyApp: (number | null)[] = [];
  for (let d = 0; d < days; d++) {
    const dt = new Date(start + d * 86_400_000);
    const iso = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    dailyTime.push(iso);
    for (let h = 0; h < 24; h++) {
      hourlyTime.push(`${iso}T${pad2(h)}:00`);
      const t = opts.hourlyTemp ? opts.hourlyTemp(d, h) : h >= 22 || h <= 6 ? (opts.baseMinC ?? 6) + (h === 5 ? 0 : 1) : 18;
      hourlyTemp.push(t);
      hourlyApp.push(t === null ? null : t - 2);
    }
  }
  const hLen = hourlyTime.length;
  return {
    latitude: 28.5, longitude: 77.25, generationtime_ms: 1.4, utc_offset_seconds: 19800,
    timezone: "Asia/Kolkata", timezone_abbreviation: "IST", elevation: 216,
    current_units: {
      time: "iso8601", interval: "seconds", temperature_2m: "°C", apparent_temperature: "°C",
      relative_humidity_2m: "%", wind_speed_10m: "km/h", weather_code: "wmo code",
    },
    current: {
      time: "2026-12-20T11:30", interval: 900, temperature_2m: 15.2,
      apparent_temperature: 14.1, relative_humidity_2m: 58, wind_speed_10m: 8.4, weather_code: 45,
    },
    daily_units: {
      time: "iso8601", temperature_2m_min: "°C", temperature_2m_max: "°C",
      apparent_temperature_min: "°C", apparent_temperature_max: "°C", weather_code: "wmo code",
      wind_speed_10m_max: "km/h", wind_gusts_10m_max: "km/h", precipitation_probability_max: "%",
    },
    daily: {
      time: dailyTime,
      temperature_2m_min: dailyTime.map((_, i) => (opts.baseMinC ?? 6) + i * 0.5),
      temperature_2m_max: dailyTime.map(() => 22),
      apparent_temperature_min: dailyTime.map((_, i) => (opts.baseApparentC ?? 4) + i * 0.5),
      apparent_temperature_max: dailyTime.map(() => 20),
      weather_code: dailyTime.map(() => 45),
      wind_speed_10m_max: dailyTime.map(() => 14),
      wind_gusts_10m_max: dailyTime.map(() => 24),
      precipitation_probability_max: dailyTime.map(() => 10),
    },
    hourly_units: {
      time: "iso8601", temperature_2m: "°C", apparent_temperature: "°C",
      relative_humidity_2m: "%", dew_point_2m: "°C", wind_speed_10m: "km/h", weather_code: "wmo code",
    },
    hourly: {
      time: hourlyTime, temperature_2m: hourlyTemp, apparent_temperature: hourlyApp,
      relative_humidity_2m: Array(hLen).fill(62), dew_point_2m: Array(hLen).fill(4),
      wind_speed_10m: Array(hLen).fill(9), weather_code: Array(hLen).fill(2),
    },
  };
}

const jsonRes = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status, headers: { "content-type": "application/json", ...headers },
  });

const makeClient = (fetchImpl: typeof fetch, extra: Partial<ConstructorParameters<typeof OpenMeteoClient>[0]> = {}) =>
  new OpenMeteoClient({
    fetchImpl, sleepImpl: async () => {}, randomImpl: () => 0.5,
    nowImpl: () => NOW, maxRetries: 2, baseBackoffMs: 10, ...extra,
  });

test("valid Delhi Open-Meteo response normalizes current, 7 daily, 168 hourly and grid metadata", async () => {
  const client = makeClient(async () => jsonRes(makeDelhiPayload()));
  const res = await client.fetchForecast(28.524, 77.216);
  assert.equal(res.cacheHit, false);
  assert.equal(res.dedupHit, false);
  assert.equal(res.weather.daily.length, 7);
  assert.equal(res.weather.hourly.length, 168);
  assert.equal(res.weather.current?.temperatureC, 15.2);
  assert.equal(res.weather.elevationM, 216);
  assert.equal(res.weather.timezone, "Asia/Kolkata");
  assert.deepEqual(res.weather.requestedLocation, { lat: 28.524, lng: 77.216 });
  assert.deepEqual(res.weather.gridLocation, { lat: 28.5, lng: 77.25 });
  assert.notDeepEqual(res.weather.gridLocation, res.weather.requestedLocation);
  assert.equal(res.weather.nullCount, 0);
  assert.ok(res.weather.coldestOvernight);
});

test("buildForecastUrl enforces endpoint, metric units, timezone=auto, land cell and clamps days 1..16", () => {
  const u1 = new URL(buildForecastUrl(28.524, 77.216, { ...DEFAULT_WEATHER_CONFIG, forecastDays: 0 }));
  assert.equal(`${u1.origin}${u1.pathname}`, OPEN_METEO_ENDPOINT);
  assert.equal(u1.searchParams.get("temperature_unit"), "celsius");
  assert.equal(u1.searchParams.get("wind_speed_unit"), "kmh");
  assert.equal(u1.searchParams.get("precipitation_unit"), "mm");
  assert.equal(u1.searchParams.get("timezone"), "auto");
  assert.equal(u1.searchParams.get("cell_selection"), "land");
  assert.equal(u1.searchParams.get("forecast_days"), "1");
  const u2 = new URL(buildForecastUrl(28.524, 77.216, { ...DEFAULT_WEATHER_CONFIG, forecastDays: 99 }));
  assert.equal(u2.searchParams.get("forecast_days"), "16");
  const u3 = new URL(buildForecastUrl(28.524, 77.216, { ...DEFAULT_WEATHER_CONFIG, forecastDays: Number.NaN }));
  assert.equal(u3.searchParams.get("forecast_days"), "7");
});

test("invalid coordinates fail immediately with zero fetch calls", async () => {
  let calls = 0;
  const client = makeClient(async () => { calls += 1; return jsonRes(makeDelhiPayload()); });
  for (const [lat, lng] of [[NaN, 77], [Infinity, 77], [91, 77], [28, -181]]) {
    await assert.rejects(
      client.fetchForecast(lat, lng),
      (err: unknown) => err instanceof WeatherError && err.code === "invalid_coordinates" && !err.retryable,
    );
  }
  assert.equal(calls, 0);
});

test("HTTP 400 with Open-Meteo reason fails without retry", async () => {
  let calls = 0;
  const client = makeClient(async () => {
    calls += 1;
    return jsonRes({ error: true, reason: "Invalid latitude range" }, 400);
  });
  await assert.rejects(
    client.fetchForecast(28.52, 77.21),
    (err: unknown) =>
      err instanceof WeatherError && err.code === "http_4xx" && err.status === 400 &&
      !err.retryable && err.message.includes("Invalid latitude range"),
  );
  assert.equal(calls, 1);
});

test("HTTP 429 retries and respects Retry-After header", async () => {
  const sleeps: number[] = [];
  let calls = 0;
  const client = makeClient(
    async () => {
      calls += 1;
      return calls === 1 ? jsonRes({ error: true }, 429, { "retry-after": "2" }) : jsonRes(makeDelhiPayload());
    },
    { sleepImpl: async (ms) => { sleeps.push(ms); } },
  );
  const res = await client.fetchForecast(28.52, 77.21);
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [2000]);
  assert.equal(res.weather.daily.length, 7);
  assert.equal(parseRetryAfterMs(new Date(NOW + 5000).toUTCString(), NOW), 5000);
  assert.equal(parseRetryAfterMs("999", NOW), 60_000);
});

test("HTTP 500, timeout AbortError, network error and malformed JSON behave cleanly", async () => {
  let c500 = 0;
  await assert.rejects(
    makeClient(async () => { c500 += 1; return jsonRes("err", 500); }).fetchForecast(28.52, 77.21),
    (e: unknown) => e instanceof WeatherError && e.code === "http_5xx" && e.retryable,
  );
  assert.equal(c500, 3);

  let cAbort = 0;
  await assert.rejects(
    makeClient(async () => {
      cAbort += 1;
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    }).fetchForecast(28.52, 77.21),
    (e: unknown) => e instanceof WeatherError && e.code === "timeout" && e.retryable,
  );
  assert.equal(cAbort, 3);

  let cNet = 0;
  await assert.rejects(
    makeClient(async () => { cNet += 1; throw new TypeError("socket hang up"); }).fetchForecast(28.52, 77.21),
    (e: unknown) => e instanceof WeatherError && e.code === "network" && e.retryable,
  );
  assert.equal(cNet, 3);

  let cJson = 0;
  await assert.rejects(
    makeClient(async () => { cJson += 1; return jsonRes("{bad json"); }).fetchForecast(28.52, 77.21),
    (e: unknown) => e instanceof WeatherError && e.code === "malformed_json" && !e.retryable,
  );
  assert.equal(cJson, 1);
});

test("validator rejects missing vars, length mismatches, bad dates, wrong units and counts nulls", () => {
  const missingDaily = makeDelhiPayload();
  delete (missingDaily.daily as Record<string, unknown>).temperature_2m_min;
  assert.throws(() => validateOpenMeteoPayload(missingDaily), /daily\.temperature_2m_min/);

  const missingHourly = makeDelhiPayload();
  delete (missingHourly.hourly as Record<string, unknown>).dew_point_2m;
  assert.throws(() => validateOpenMeteoPayload(missingHourly), /hourly\.dew_point_2m/);

  const mismatch = makeDelhiPayload();
  mismatch.hourly.wind_speed_10m.pop();
  assert.throws(() => validateOpenMeteoPayload(mismatch), /misaligned array/);

  const badDate = makeDelhiPayload();
  badDate.daily.time[0] = "2026-02-30";
  assert.throws(() => validateOpenMeteoPayload(badDate), /Invalid timestamp/);

  const badTempUnit = makeDelhiPayload();
  badTempUnit.daily_units.temperature_2m_min = "°F";
  assert.throws(() => validateOpenMeteoPayload(badTempUnit), /Unexpected unit/);

  const badWindUnit = makeDelhiPayload();
  badWindUnit.hourly_units.wind_speed_10m = "m/s";
  assert.throws(() => validateOpenMeteoPayload(badWindUnit), /Unexpected unit/);

  const withNulls = makeDelhiPayload();
  (withNulls.current as Record<string, unknown>).temperature_2m = null;
  (withNulls.daily.wind_gusts_10m_max as (number | null)[])[0] = null;
  (withNulls.hourly.dew_point_2m as (number | null)[])[3] = null;
  (withNulls.hourly.temperature_2m as (number | null)[])[4] = null;
  assert.equal(validateOpenMeteoPayload(withNulls).nullCount, 4);
});

test("normalization handles overnight midnight window, threshold hours, rounding, units and coldestOvernight", async () => {
  const cfg: WeatherConfig = { ...DEFAULT_WEATHER_CONFIG, overnightStartHour: 20, overnightEndHour: 7 };
  const hourly = Array.from({ length: 48 }, (_, i) => {
    const d = i < 24 ? "2026-12-31" : "2027-01-01";
    const temp = i === 19 ? 2 : i === 20 ? 9 : i === 23 ? 5 : i === 25 ? 4 : i === 31 ? 8 : i === 32 ? 1 : 15;
    return {
      time: `${d}T${pad2(i % 24)}:00`, temperatureC: temp, apparentTemperatureC: temp - 1,
      relativeHumidityPct: 60, dewPointC: 3, windSpeedKmh: 12, weatherCode: 0,
    };
  });
  const [n0] = analyzeOvernightWindows(hourly, ["2026-12-31", "2027-01-01"], cfg);
  assert.equal(n0.startTime, "2026-12-31T20:00");
  assert.equal(n0.endTime, "2027-01-01T07:00");
  assert.equal(n0.sampleCount, 12);
  assert.equal(n0.minTempC, 4); // excludes 19:00 (2C) and 08:00 (1C)
  assert.equal(n0.hoursBelowThreshold, 4);

  const g1 = roundGridCoord(28.521, 77.211, 0.02, 7);
  assert.equal(g1.gridKey, roundGridCoord(28.529, 77.219, 0.02, 7).gridKey);
  assert.notEqual(g1.gridKey, roundGridCoord(28.521, 77.211, 0.02, 5).gridKey);
  assert.equal(roundGridCoord(-0.0001, -0.0001, 0.02, 7).lat, 0);
  assert.equal(celsiusToFahrenheit(0), 32);
  assert.equal(celsiusToFahrenheit(100), 212);
  assert.equal(kmhToMs(36), 10);

  const payload = makeDelhiPayload({
    days: 4,
    hourlyTemp: (d, h) => {
      const night = h >= 20 ? d : h <= 7 ? d - 1 : -1;
      return night === 0 ? 7 : night === 1 ? 4 : night === 2 ? -2 : 20;
    },
  });
  const r = await makeClient(async () => jsonRes(payload)).fetchForecast(28.52, 77.21, { ...DEFAULT_WEATHER_CONFIG, forecastDays: 4 });
  assert.equal(r.weather.coldestOvernight?.nightDate, "2026-12-21");
  assert.equal(r.weather.coldestOvernight?.minTempC, 4); // ignores night 2 (-2C) when first 2 nights have data
});

test("cache hit and concurrent singleflight dedup issue only one fetch for nearby coords", async () => {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const client = makeClient(async () => { calls += 1; await gate; return jsonRes(makeDelhiPayload()); });
  const p1 = client.fetchForecast(28.521, 77.211);
  const p2 = client.fetchForecast(28.528, 77.217);
  release();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.equal(r1.dedupHit, false);
  assert.equal(r2.dedupHit, true);
  assert.deepEqual(r1.weather.requestedLocation, { lat: 28.521, lng: 77.211 });
  assert.deepEqual(r2.weather.requestedLocation, { lat: 28.528, lng: 77.217 });
  const r3 = await client.fetchForecast(28.522, 77.212);
  assert.equal(calls, 1);
  assert.equal(r3.cacheHit, true);
  assert.equal(client.getMetrics().fetchCount, 1);
  assert.equal(client.getMetrics().dedupSaved, 1);
  assert.equal(client.getMetrics().cacheHits, 1);
});
