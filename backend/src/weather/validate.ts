import {
  CURRENT_VARIABLES,
  DAILY_VARIABLES,
  HOURLY_VARIABLES,
  type Coordinates,
} from "../../../packages/weather-types.ts";

export type WeatherErrorCode =
  | "invalid_coordinates" | "http_4xx" | "rate_limited" | "http_5xx"
  | "timeout" | "network" | "malformed_json" | "invalid_response";

export class WeatherError extends Error {
  constructor(
    public code: WeatherErrorCode,
    message: string,
    public retryable: boolean,
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "WeatherError";
  }
}

export type ValidatedCurrent = {
  time: string;
  interval: number | null;
  temperature_2m: number | null;
  apparent_temperature: number | null;
  relative_humidity_2m: number | null;
  wind_speed_10m: number | null;
  weather_code: number | null;
};

export type ValidatedDaily = {
  time: string[];
  temperature_2m_min: (number | null)[];
  temperature_2m_max: (number | null)[];
  apparent_temperature_min: (number | null)[];
  apparent_temperature_max: (number | null)[];
  weather_code: (number | null)[];
  wind_speed_10m_max: (number | null)[];
  wind_gusts_10m_max: (number | null)[];
  precipitation_probability_max: (number | null)[];
};

export type ValidatedHourly = {
  time: string[];
  temperature_2m: (number | null)[];
  apparent_temperature: (number | null)[];
  relative_humidity_2m: (number | null)[];
  dew_point_2m: (number | null)[];
  wind_speed_10m: (number | null)[];
  weather_code: (number | null)[];
};

export type ValidatedOpenMeteoPayload = {
  latitude: number;
  longitude: number;
  elevation: number | null;
  generationtime_ms: number | null;
  timezone: string;
  timezone_abbreviation: string;
  utc_offset_seconds: number;
  current: ValidatedCurrent | null;
  daily: ValidatedDaily;
  hourly: ValidatedHourly;
  nullCount: number;
};

const CURRENT_UNITS: Record<string, string> = {
  time: "iso8601", temperature_2m: "°C", apparent_temperature: "°C",
  relative_humidity_2m: "%", wind_speed_10m: "km/h", weather_code: "wmo code",
};
const DAILY_UNITS: Record<string, string> = {
  time: "iso8601", temperature_2m_min: "°C", temperature_2m_max: "°C",
  apparent_temperature_min: "°C", apparent_temperature_max: "°C",
  weather_code: "wmo code", wind_speed_10m_max: "km/h",
  wind_gusts_10m_max: "km/h", precipitation_probability_max: "%",
};
const HOURLY_UNITS: Record<string, string> = {
  time: "iso8601", temperature_2m: "°C", apparent_temperature: "°C",
  relative_humidity_2m: "%", dew_point_2m: "°C",
  wind_speed_10m: "km/h", weather_code: "wmo code",
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HOURLY_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const CURRENT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isFiniteInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

function fail(message: string): never {
  throw new WeatherError("invalid_response", message, false);
}

function validCalendarDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidDate(v: unknown): v is string {
  const m = typeof v === "string" ? DATE_RE.exec(v) : null;
  return Boolean(m && validCalendarDate(Number(m[1]), Number(m[2]), Number(m[3])));
}

function isValidTime(v: unknown, re: RegExp): v is string {
  const m = typeof v === "string" ? re.exec(v) : null;
  if (!m) return false;
  const h = Number(m[4]), min = Number(m[5]), sec = m[6] === undefined ? 0 : Number(m[6]);
  return validCalendarDate(Number(m[1]), Number(m[2]), Number(m[3])) && h <= 23 && min <= 59 && sec <= 59;
}

function assertUnits(units: unknown, expected: Record<string, string>, section: string): void {
  if (!isRecord(units)) fail(`Missing or invalid ${section} object`);
  for (const [k, want] of Object.entries(expected)) {
    if (units[k] !== want) fail(`Unexpected unit for ${section}.${k}: expected "${want}", got ${String(units[k])}`);
  }
}

function readOptionalNum(v: unknown, field: string): number | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`Invalid numeric field: ${field}`);
  return v;
}

function readNullableNum(v: unknown, field: string): number | null {
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v)) fail(`Invalid numeric field: ${field}`);
  return v;
}

function readTimeSeries(obj: Record<string, unknown>, section: string, ok: (v: unknown) => v is string): string[] {
  if (!Array.isArray(obj.time)) fail(`Missing or invalid ${section}.time array`);
  return obj.time.map((item, i) => (ok(item) ? item : fail(`Invalid timestamp at ${section}.time[${i}]`)));
}

const FIELD_RANGES: Record<string, [number, number]> = {
  temperature_2m: [-90, 65],
  temperature_2m_min: [-90, 65],
  temperature_2m_max: [-90, 65],
  apparent_temperature: [-110, 75],
  apparent_temperature_min: [-110, 75],
  apparent_temperature_max: [-110, 75],
  dew_point_2m: [-100, 60],
  relative_humidity_2m: [0, 100],
  precipitation_probability_max: [0, 100],
  wind_speed_10m: [0, 500],
  wind_speed_10m_max: [0, 500],
  wind_gusts_10m_max: [0, 500],
};

function assertRange(val: number, key: string, label: string): void {
  const range = FIELD_RANGES[key];
  if (range && (val < range[0] || val > range[1])) {
    fail(`Out-of-range value at ${label}: ${val}`);
  }
}

function readSeriesGroup<K extends string>(
  obj: Record<string, unknown>,
  keys: readonly K[],
  expectedLen: number,
  section: string,
): { series: Record<K, (number | null)[]>; nulls: number } {
  let nulls = 0;
  const series = {} as Record<K, (number | null)[]>;
  for (const key of keys) {
    const arr = obj[key];
    if (!Array.isArray(arr) || arr.length !== expectedLen) {
      fail(`Invalid or misaligned array: ${section}.${key}`);
    }
    series[key] = arr.map((item, i) => {
      if (item === null) {
        nulls += 1;
        return null;
      }
      if (typeof item === "number" && Number.isFinite(item)) {
        assertRange(item, key, `${section}.${key}[${i}]`);
        return item;
      }
      return fail(`Invalid numeric entry at ${section}.${key}[${i}]`);
    });
  }
  return { series, nulls };
}

export function validateCoordinates(lat: unknown, lng: unknown): Coordinates {
  if (!isFiniteInRange(lat, -90, 90)) {
    throw new WeatherError("invalid_coordinates", "Latitude must be a finite number between -90 and 90", false);
  }
  if (!isFiniteInRange(lng, -180, 180)) {
    throw new WeatherError("invalid_coordinates", "Longitude must be a finite number between -180 and 180", false);
  }
  return { lat: lat === 0 ? 0 : lat, lng: lng === 0 ? 0 : lng };
}

export function validateOpenMeteoPayload(raw: unknown): ValidatedOpenMeteoPayload {
  if (!isRecord(raw)) fail("Response payload must be a JSON object");
  if (raw.error === true) {
    const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
    fail(reason ? `Open-Meteo error: ${reason}` : "Open-Meteo returned an error");
  }
  if (!isFiniteInRange(raw.latitude, -90, 90)) fail("Invalid response latitude");
  if (!isFiniteInRange(raw.longitude, -180, 180)) fail("Invalid response longitude");
  if (typeof raw.timezone !== "string" || !raw.timezone.trim()) fail("Invalid or empty response timezone");
  if (typeof raw.utc_offset_seconds !== "number" || !Number.isFinite(raw.utc_offset_seconds)) {
    fail("Invalid response utc_offset_seconds");
  }
  if (raw.timezone_abbreviation !== undefined && typeof raw.timezone_abbreviation !== "string") {
    fail("Invalid response timezone_abbreviation");
  }

  let nullCount = 0;
  let current: ValidatedCurrent | null = null;
  if (raw.current !== undefined && raw.current !== null) {
    if (!isRecord(raw.current)) fail("Invalid current object");
    assertUnits(raw.current_units, CURRENT_UNITS, "current_units");
    const cUnits = raw.current_units as Record<string, unknown>;
    if (cUnits.interval !== undefined && cUnits.interval !== "seconds") {
      fail(`Unexpected unit for current_units.interval: ${String(cUnits.interval)}`);
    }
    if (!isValidTime(raw.current.time, CURRENT_RE)) fail("Invalid current.time");
    const interval = readOptionalNum(raw.current.interval, "current.interval");
    if (raw.current.interval === null) nullCount += 1;
    const cVals = {} as Record<(typeof CURRENT_VARIABLES)[number], number | null>;
    for (const key of CURRENT_VARIABLES) {
      const val = readNullableNum(raw.current[key], `current.${key}`);
      if (val === null) nullCount += 1;
      else assertRange(val, key, `current.${key}`);
      cVals[key] = val;
    }
    current = { time: raw.current.time, interval, ...cVals };
  }

  assertUnits(raw.daily_units, DAILY_UNITS, "daily_units");
  if (!isRecord(raw.daily)) fail("Missing or invalid daily object");
  const dailyTime = readTimeSeries(raw.daily, "daily", isValidDate);
  if (dailyTime.length === 0) fail("Empty daily.time array");
  const dailyGroup = readSeriesGroup(raw.daily, DAILY_VARIABLES, dailyTime.length, "daily");
  nullCount += dailyGroup.nulls;

  assertUnits(raw.hourly_units, HOURLY_UNITS, "hourly_units");
  if (!isRecord(raw.hourly)) fail("Missing or invalid hourly object");
  const hourlyTime = readTimeSeries(raw.hourly, "hourly", (v): v is string => isValidTime(v, HOURLY_RE));
  if (hourlyTime.length === 0) fail("Empty hourly.time array");
  const hourlyGroup = readSeriesGroup(raw.hourly, HOURLY_VARIABLES, hourlyTime.length, "hourly");
  nullCount += hourlyGroup.nulls;

  return {
    latitude: raw.latitude,
    longitude: raw.longitude,
    elevation: readOptionalNum(raw.elevation, "elevation"),
    generationtime_ms: readOptionalNum(raw.generationtime_ms, "generationtime_ms"),
    timezone: raw.timezone,
    timezone_abbreviation: raw.timezone_abbreviation ?? "",
    utc_offset_seconds: raw.utc_offset_seconds,
    current,
    daily: { time: dailyTime, ...dailyGroup.series },
    hourly: { time: hourlyTime, ...hourlyGroup.series },
    nullCount,
  };
}
