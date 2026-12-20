import { selectUpcomingOvernightWindows } from "../../../packages/weather-policy.ts";
import type {
  Coordinates,
  CurrentConditions,
  DailyForecastPoint,
  HourlyForecastPoint,
  NormalizedWeather,
  OvernightWindowSummary,
  WeatherConfig,
} from "../../../packages/weather-types.ts";
import type { ValidatedOpenMeteoPayload } from "./validate.ts";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function addCalendarDays(isoDate: string, days: number): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function roundGridCoord(
  lat: number,
  lng: number,
  deg = 0.02,
  forecastDays = 7,
  overnightStartHour = 20,
  overnightEndHour = 7,
  exposureBelowC = 10,
): { lat: number; lng: number; gridKey: string } {
  const safeDeg = Number.isFinite(deg) && deg > 0 ? deg : 0.02;
  const fracPart = safeDeg.toFixed(6).replace(/0+$/, "").split(".")[1] ?? "";
  const decimals = Math.max(2, fracPart.length);
  const roundedLat = clamp(
    Number((Math.round(lat / safeDeg) * safeDeg).toFixed(decimals)),
    -90,
    90,
  );
  const roundedLng = clamp(
    Number((Math.round(lng / safeDeg) * safeDeg).toFixed(decimals)),
    -180,
    180,
  );
  const normLat = roundedLat === 0 ? 0 : roundedLat;
  const normLng = roundedLng === 0 ? 0 : roundedLng;
  const days = Number.isFinite(forecastDays)
    ? clamp(Math.trunc(forecastDays), 1, 16)
    : 7;
  const startH = Number.isFinite(overnightStartHour)
    ? clamp(Math.trunc(overnightStartHour), 0, 23)
    : 20;
  const endH = Number.isFinite(overnightEndHour)
    ? clamp(Math.trunc(overnightEndHour), 0, 23)
    : 7;
  const expC = Number.isFinite(exposureBelowC)
    ? Math.round(exposureBelowC * 10) / 10
    : 10;
  const gridKey = `${normLat.toFixed(decimals)}:${normLng.toFixed(decimals)}:${days}d:${startH}-${endH}:t${expC}`;
  return { lat: normLat, lng: normLng, gridKey };
}

export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

export function kmhToMs(kmh: number): number {
  return kmh / 3.6;
}

export function analyzeOvernightWindows(
  hourly: HourlyForecastPoint[],
  dailyDates: string[],
  config: WeatherConfig,
): OvernightWindowSummary[] {
  const byDate = new Map<string, HourlyForecastPoint[]>();
  for (const point of hourly) {
    const dateKey = point.time.slice(0, 10);
    const bucket = byDate.get(dateKey);
    if (bucket) {
      bucket.push(point);
    } else {
      byDate.set(dateKey, [point]);
    }
  }

  const startHour = clamp(Math.trunc(config.overnightStartHour), 0, 23);
  const endHour = clamp(Math.trunc(config.overnightEndHour), 0, 23);
  const crossesMidnight = startHour > endHour;
  const threshold = config.coldThresholds.exposureBelowC;

  return dailyDates.map((nightDate) => {
    const nextDate = crossesMidnight ? addCalendarDays(nightDate, 1) : nightDate;
    const startTime = `${nightDate}T${pad2(startHour)}:00`;
    const endTime = `${nextDate}T${pad2(endHour)}:00`;

    const candidates = crossesMidnight
      ? [...(byDate.get(nightDate) ?? []), ...(byDate.get(nextDate) ?? [])]
      : (byDate.get(nightDate) ?? []);

    let minTempC: number | null = null;
    let minApparentC: number | null = null;
    let maxWindKmh: number | null = null;
    let hoursBelowThreshold = 0;
    let sampleCount = 0;

    for (const point of candidates) {
      if (point.time < startTime || point.time > endTime) continue;
      sampleCount += 1;
      if (point.temperatureC !== null) {
        if (minTempC === null || point.temperatureC < minTempC) {
          minTempC = point.temperatureC;
        }
        if (point.temperatureC < threshold) {
          hoursBelowThreshold += 1;
        }
      }
      if (point.apparentTemperatureC !== null) {
        if (minApparentC === null || point.apparentTemperatureC < minApparentC) {
          minApparentC = point.apparentTemperatureC;
        }
      }
      if (point.windSpeedKmh !== null) {
        if (maxWindKmh === null || point.windSpeedKmh > maxWindKmh) {
          maxWindKmh = point.windSpeedKmh;
        }
      }
    }

    return {
      nightDate,
      startTime,
      endTime,
      minTempC,
      minApparentC,
      maxWindKmh,
      hoursBelowThreshold,
      sampleCount,
    };
  });
}

function pickColdestOvernight(
  nights: OvernightWindowSummary[],
  now: number,
  utcOffsetSeconds: number,
): OvernightWindowSummary | null {
  const withTemp = (list: OvernightWindowSummary[]) =>
    list.filter((n) => n.sampleCount > 0 && n.minTempC !== null);
  const upcoming = selectUpcomingOvernightWindows(
    { overnightNights: nights, utcOffsetSeconds },
    now,
  );
  const firstTwo = withTemp(upcoming.slice(0, 2));
  const pool = firstTwo.length > 0 ? firstTwo : withTemp(upcoming);
  if (pool.length === 0) return null;

  let coldest = pool[0];
  for (let i = 1; i < pool.length; i++) {
    if ((pool[i].minTempC as number) < (coldest.minTempC as number)) {
      coldest = pool[i];
    }
  }
  return coldest;
}

export function normalizeOpenMeteo(
  validated: ValidatedOpenMeteoPayload,
  requested: Coordinates,
  config: WeatherConfig,
  now: number,
): NormalizedWeather {
  const current: CurrentConditions | null = validated.current
    ? {
        time: validated.current.time,
        intervalSeconds: validated.current.interval,
        temperatureC: validated.current.temperature_2m,
        apparentTemperatureC: validated.current.apparent_temperature,
        relativeHumidityPct: validated.current.relative_humidity_2m,
        windSpeedKmh: validated.current.wind_speed_10m,
        weatherCode: validated.current.weather_code,
      }
    : null;

  const daily: DailyForecastPoint[] = validated.daily.time.map((date, i) => ({
    date,
    tempMinC: validated.daily.temperature_2m_min[i],
    tempMaxC: validated.daily.temperature_2m_max[i],
    apparentMinC: validated.daily.apparent_temperature_min[i],
    apparentMaxC: validated.daily.apparent_temperature_max[i],
    weatherCode: validated.daily.weather_code[i],
    windSpeedMaxKmh: validated.daily.wind_speed_10m_max[i],
    windGustsMaxKmh: validated.daily.wind_gusts_10m_max[i],
    precipitationProbMaxPct: validated.daily.precipitation_probability_max[i],
  }));

  const hourly: HourlyForecastPoint[] = validated.hourly.time.map((time, i) => ({
    time,
    temperatureC: validated.hourly.temperature_2m[i],
    apparentTemperatureC: validated.hourly.apparent_temperature[i],
    relativeHumidityPct: validated.hourly.relative_humidity_2m[i],
    dewPointC: validated.hourly.dew_point_2m[i],
    windSpeedKmh: validated.hourly.wind_speed_10m[i],
    weatherCode: validated.hourly.weather_code[i],
  }));

  const overnightNights = analyzeOvernightWindows(
    hourly,
    validated.daily.time,
    config,
  );
  const coldestOvernight = pickColdestOvernight(
    overnightNights,
    now,
    validated.utc_offset_seconds,
  );

  return {
    requestedLocation: { lat: requested.lat, lng: requested.lng },
    gridLocation: { lat: validated.latitude, lng: validated.longitude },
    elevationM: validated.elevation,
    timezone: validated.timezone,
    timezoneAbbreviation: validated.timezone_abbreviation,
    utcOffsetSeconds: validated.utc_offset_seconds,
    generationTimeMs: validated.generationtime_ms,
    fetchedAt: now,
    forecastDays: daily.length,
    current,
    daily,
    hourly,
    overnightNights,
    coldestOvernight,
    nullCount: validated.nullCount,
  };
}
