import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "./weather-types.ts";

export type ThermalResolution = {
  minTempC: number | null;
  source: "shelter_overnight" | "shelter_daily" | "legacy_global" | "none";
  freshness: "fresh" | "stale" | "unavailable" | "invalid";
};

export type MatchWeatherDecision = {
  eligible: boolean;
  scoreBoost: number;
  minTempC: number | null;
  source: ThermalResolution["source"];
  freshness: ThermalResolution["freshness"];
  explanation: string;
};

export function resolveShelterMinTemp(
  record: ShelterWeatherRecord | undefined,
  legacyGlobalLow: number | undefined,
): ThermalResolution {
  if (
    record &&
    (record.freshness === "fresh" || record.freshness === "stale") &&
    record.forecast
  ) {
    const firstNights = record.forecast.overnightNights.slice(0, 2);
    const overnightTemps = firstNights
      .map((n) => n.minTempC)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (overnightTemps.length > 0) {
      return {
        minTempC: Math.min(...overnightTemps),
        source: "shelter_overnight",
        freshness: record.freshness,
      };
    }
    const dailyTemps = record.forecast.daily
      .slice(0, 2)
      .map((d) => d.tempMinC)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (dailyTemps.length > 0) {
      return {
        minTempC: Math.min(...dailyTemps),
        source: "shelter_daily",
        freshness: record.freshness,
      };
    }
  }

  if (
    !record &&
    typeof legacyGlobalLow === "number" &&
    Number.isFinite(legacyGlobalLow)
  ) {
    return {
      minTempC: legacyGlobalLow,
      source: "legacy_global",
      freshness: "stale",
    };
  }

  return {
    minTempC: null,
    source: "none",
    freshness: record?.freshness ?? "unavailable",
  };
}

export function evaluateMatchWeather(
  lotWarmth: number,
  needWarmth: number,
  isRedirect: boolean,
  record: ShelterWeatherRecord | undefined,
  legacyGlobalLow: number | undefined,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
): MatchWeatherDecision {
  const thermal = resolveShelterMinTemp(record, legacyGlobalLow);
  const { warmthGateC, warmthMinScoreC } = config.coldThresholds;
  const coldGate =
    thermal.minTempC !== null && thermal.minTempC <= warmthGateC;
  const scoreBoostActive =
    thermal.minTempC !== null && thermal.minTempC <= warmthMinScoreC;
  const requiredWarmth = isRedirect
    ? needWarmth
    : Math.max(needWarmth, coldGate ? 4 : 1);
  const eligible = lotWarmth >= requiredWarmth;
  const scoreBoost = scoreBoostActive ? lotWarmth * 3 : 0;

  let explanation: string;
  if (thermal.minTempC === null) {
    explanation = "Weather unavailable; using baseline need warmth only.";
  } else {
    const label =
      thermal.source === "shelter_overnight"
        ? "Shelter overnight low"
        : thermal.source === "shelter_daily"
          ? "Shelter daily low"
          : "Legacy board low";
    const tempStr = thermal.minTempC.toFixed(1) + "C";
    if (isRedirect && coldGate && lotWarmth < 4) {
      explanation = `${label} ${tempStr}; surplus reroute bypasses warmth gate.`;
    } else if (!eligible && coldGate) {
      explanation = `${label} ${tempStr} requires warmth >= 4 for new claims.`;
    } else if (scoreBoostActive) {
      explanation = `${label} ${tempStr} adds +${scoreBoost} warmth priority.`;
    } else {
      explanation = `${label} ${tempStr}; no cold-weather boost needed.`;
    }
  }

  return {
    eligible,
    scoreBoost,
    minTempC: thermal.minTempC,
    source: thermal.source,
    freshness: thermal.freshness,
    explanation,
  };
}
