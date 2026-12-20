import {
  isWeatherRecordExpired,
  selectUpcomingDailyPoints,
  selectUpcomingOvernightWindows,
} from "../../../packages/weather-policy.ts";
import {
  DEFAULT_WEATHER_CONFIG,
  type ColdRiskAssessment,
  type ColdRiskLevel,
  type DailyForecastPoint,
  type OvernightWindowSummary,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "../../../packages/weather-types.ts";

export const RISK_DISCLAIMER =
  "Operational planning indicator only; not a medical assessment or guarantee of shelter conditions.";

const ISO_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

const WEATHER_CODE_NOTES: Array<[match: (c: number) => boolean, note: string]> = [
  [(c) => c >= 95 && c <= 99, "Thunderstorm conditions forecast (supporting context only)."],
  [(c) => (c >= 71 && c <= 77) || (c >= 85 && c <= 86), "Snow or wintry precipitation forecast (supporting context only)."],
  [(c) => (c >= 51 && c <= 67) || (c >= 80 && c <= 84), "Rain, drizzle, or freezing precipitation forecast (supporting context only)."],
  [(c) => c === 45 || c === 48, "Fog or damp overnight conditions forecast (supporting context only)."],
];

const round1 = (value: number): number => Math.round(value * 10) / 10;

const finiteOnly = (values: Array<number | null | undefined>): number[] =>
  values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));

const minDefined = (values: Array<number | null | undefined>): number | null => {
  const nums = finiteOnly(values);
  return nums.length > 0 ? Math.min(...nums) : null;
};

const maxDefined = (values: Array<number | null | undefined>): number | null => {
  const nums = finiteOnly(values);
  return nums.length > 0 ? Math.max(...nums) : null;
};

function buildUnknown(
  dataQuality: ColdRiskAssessment["dataQuality"],
  factor: string,
  now: number,
): ColdRiskAssessment {
  return {
    level: "Unknown",
    score: 0,
    forecastPeriod: null,
    lowestTempC: null,
    lowestApparentC: null,
    coldExposureHours: 0,
    factors: [factor],
    confidence: "low",
    dataQuality,
    calculatedAt: now,
    disclaimer: RISK_DISCLAIMER,
  };
}

function resolveUnavailableReason(record?: ShelterWeatherRecord): string {
  if (!record) return "No weather record available for this shelter.";
  if (record.freshness === "invalid") {
    return record.lastError ? `Weather forecast is invalid: ${record.lastError}` : "Weather forecast data is invalid or incomplete.";
  }
  if (record.providerStatus === "missing_coords") {
    return "Shelter coordinates are missing; weather forecast cannot be fetched.";
  }
  if (record.freshness === "unavailable") {
    return record.lastError ? `Weather forecast is unavailable: ${record.lastError}` : "Weather forecast is currently unavailable.";
  }
  return "Weather forecast payload is missing.";
}

function formatForecastPeriod(
  nights: OvernightWindowSummary[],
  days: DailyForecastPoint[],
): string | null {
  if (nights.length > 0) {
    const start = nights[0].nightDate;
    const last = nights[nights.length - 1];
    const end = ISO_DATE_PREFIX.test(last.endTime) ? last.endTime.slice(0, 10) : last.nightDate;
    return start === end ? start : `${start} to ${end}`;
  }
  if (days.length > 0) {
    const start = days[0].date;
    const end = days[days.length - 1].date;
    return start === end ? start : `${start} to ${end}`;
  }
  return null;
}

export function assessShelterColdRisk(
  record: ShelterWeatherRecord | undefined,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
  now = Date.now(),
): ColdRiskAssessment {
  if (!record || record.freshness === "unavailable" || record.freshness === "invalid" || !record.forecast) {
    return buildUnknown(record?.freshness ?? "unavailable", resolveUnavailableReason(record), now);
  }

  const forecast = record.forecast;
  if (isWeatherRecordExpired(record, now)) {
    return buildUnknown("stale", "Forecast expired beyond 24h; refresh required.", now);
  }

  const upcomingNights = selectUpcomingOvernightWindows(forecast, now);
  const upcomingDays = selectUpcomingDailyPoints(forecast, now);
  const firstTwoNights = upcomingNights.slice(0, 2);
  const firstTwoDays = upcomingDays.slice(0, 2);
  const overnightMinTemp = minDefined(firstTwoNights.map((n) => n.minTempC));
  const dailyMinTemp = minDefined(firstTwoDays.map((d) => d.tempMinC));
  const effectiveMinC = overnightMinTemp ?? dailyMinTemp;
  if (effectiveMinC === null) {
    return buildUnknown("invalid", "No usable minimum temperature values in the next 48 hours.", now);
  }

  const effectiveApparentC =
    minDefined(firstTwoNights.map((n) => n.minApparentC)) ??
    minDefined(firstTwoDays.map((d) => d.apparentMinC));
  const { criticalMinC, highMinC, elevatedMinC, exposureBelowC, windChillPenaltyKmh } =
    config.coldThresholds;

  const factors: string[] = [];
  const tempSource = overnightMinTemp !== null ? "overnight forecast" : "daily forecast";
  let score =
    effectiveMinC <= criticalMinC
      ? 60
      : effectiveMinC <= highMinC
        ? 42
        : effectiveMinC <= elevatedMinC
          ? 22
          : effectiveMinC <= 14
            ? 10
            : 0;
  factors.push(
    `Minimum air temperature ${round1(effectiveMinC)}°C (${tempSource}; base ${score} pts).`,
  );

  if (effectiveApparentC !== null) {
    const deltaC = Math.max(0, effectiveMinC - effectiveApparentC);
    if (deltaC >= 1) {
      const feelsLikePts = Math.min(15, Math.round(deltaC * 4));
      score += feelsLikePts;
      factors.push(
        `Feels-like temperature reaches ${round1(effectiveApparentC)}°C (${round1(deltaC)}°C colder than air temp; +${feelsLikePts} pts, capped at 15).`,
      );
    }
  }

  const coldExposureHours = firstTwoNights.reduce(
    (sum, n) => sum + (Number.isFinite(n.hoursBelowThreshold) ? Math.max(0, n.hoursBelowThreshold) : 0),
    0,
  );
  const exposurePts = Math.min(15, coldExposureHours);
  if (exposurePts > 0) {
    score += exposurePts;
    factors.push(
      `Sustained cold exposure: ${coldExposureHours}h below ${exposureBelowC}°C across first 2 nights (+${exposurePts} pts, capped at 15).`,
    );
  }

  const overnightNight0 = upcomingNights[0]?.minTempC ?? null;
  const overnightLater = minDefined(upcomingNights.slice(2, 5).map((n) => n.minTempC));
  const useOvernightTrend = overnightNight0 !== null && overnightLater !== null;
  const trendStart = useOvernightTrend ? overnightNight0 : (upcomingDays[0]?.tempMinC ?? null);
  const trendLater = useOvernightTrend
    ? overnightLater
    : minDefined(upcomingDays.slice(2, 5).map((d) => d.tempMinC));
  if (trendStart !== null && trendLater !== null) {
    const trendDelta = trendLater - trendStart;
    if (trendDelta <= -2) {
      score += 5;
      factors.push(
        `Multi-night cooling trend: nights 3-5 drop ${round1(Math.abs(trendDelta))}°C to ${round1(trendLater)}°C (+5 pts).`,
      );
    } else if (trendDelta >= 2) {
      factors.push(
        `Multi-night warming trend: nights 3-5 rise ${round1(trendDelta)}°C to ${round1(trendLater)}°C (no penalty).`,
      );
    }
  }

  const maxWindKmh =
    maxDefined(firstTwoDays.map((d) => d.windSpeedMaxKmh)) ??
    maxDefined(firstTwoNights.map((n) => n.maxWindKmh));
  if (maxWindKmh !== null && maxWindKmh >= windChillPenaltyKmh) {
    score += 5;
    factors.push(`Brisk wind up to ${round1(maxWindKmh)} km/h adds supporting chill context (+5 pts).`);
  }

  const dailyCodes = firstTwoDays.map((d) => d.weatherCode);
  const codes = finiteOnly(
    dailyCodes.some((c) => c !== null) ? dailyCodes : [forecast.current?.weatherCode ?? null],
  );
  for (const [match, note] of WEATHER_CODE_NOTES) {
    if (codes.some(match)) factors.push(note);
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const level: ColdRiskLevel =
    score >= 65 || effectiveMinC <= criticalMinC
      ? "Critical"
      : score >= 42 || effectiveMinC <= highMinC
        ? "High"
        : score >= 22 || effectiveMinC <= elevatedMinC
          ? "Elevated"
          : "Normal";

  const overnightSamples = firstTwoNights.reduce(
    (sum, n) => sum + (Number.isFinite(n.sampleCount) ? n.sampleCount : 0),
    0,
  );
  let confidence: ColdRiskAssessment["confidence"];
  if (record.freshness === "stale") {
    confidence = "low";
    factors.push("Forecast is stale (within 24h); confidence reduced.");
  } else if (forecast.nullCount === 0 && overnightSamples >= 12) {
    confidence = "high";
  } else {
    confidence = "medium";
    factors.push(
      forecast.nullCount > 0
        ? `Forecast contains ${forecast.nullCount} missing data point(s); confidence is medium.`
        : "Limited overnight hourly samples available; confidence is medium.",
    );
  }

  return {
    level,
    score,
    forecastPeriod: formatForecastPeriod(firstTwoNights, firstTwoDays),
    lowestTempC: round1(effectiveMinC),
    lowestApparentC: effectiveApparentC !== null ? round1(effectiveApparentC) : null,
    coldExposureHours,
    factors,
    confidence,
    dataQuality: record.freshness,
    calculatedAt: now,
    disclaimer: RISK_DISCLAIMER,
  };
}
