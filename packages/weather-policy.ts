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

export type ItemThermalPolicy = {
  /** Whether the <= warmthGateC minimum warmth >= 4 rule applies to new claims. */
  applyColdGate: boolean;
  /** Score bonus multiplier per warmth point when <= warmthMinScoreC. */
  scoreMultiplier: number;
  /** Short rationale shown in docs and tests. */
  rationale: string;
};

/**
 * Category-specific thermal relevance policy.
 * Preserves the repository's existing cold-weather gate (warmth >= 4 at <= 4C
 * for new claims, bypassed on picked-up surplus reroutes) across all categories,
 * while differentiating cold-weather priority score multipliers by garment role.
 */
export const ITEM_THERMAL_POLICY: Record<string, ItemThermalPolicy> = {
  Blanket: {
    applyColdGate: true,
    scoreMultiplier: 3,
    rationale: "Primary overnight thermal protection.",
  },
  "Sleeping bag": {
    applyColdGate: true,
    scoreMultiplier: 3,
    rationale: "Primary overnight insulation for extreme cold.",
  },
  Jacket: {
    applyColdGate: true,
    scoreMultiplier: 2.5,
    rationale: "Core outer insulation during low-temperature exposure.",
  },
  Sweater: {
    applyColdGate: true,
    scoreMultiplier: 2.5,
    rationale: "Mid-layer core insulation during low-temperature exposure.",
  },
  Cap: {
    applyColdGate: true,
    scoreMultiplier: 1,
    rationale: "Thermal accessory; keeps cold-gate invariant with lower priority boost.",
  },
  Socks: {
    applyColdGate: true,
    scoreMultiplier: 1,
    rationale: "Thermal accessory; keeps cold-gate invariant with lower priority boost.",
  },
};

export function getItemThermalPolicy(itemCategory?: string): ItemThermalPolicy {
  if (!itemCategory) {
    return {
      applyColdGate: true,
      scoreMultiplier: 3,
      rationale: "Default core insulation policy.",
    };
  }
  return (
    ITEM_THERMAL_POLICY[itemCategory] ?? {
      applyColdGate: true,
      scoreMultiplier: 3,
      rationale: "Default core insulation policy.",
    }
  );
}

export type MatchWeatherDecision = {
  eligible: boolean;
  scoreBoost: number;
  minTempC: number | null;
  source: ThermalResolution["source"];
  freshness: ThermalResolution["freshness"];
  explanation: string;
};

export const STALE_WEATHER_EXPIRY_MS = 24 * 60 * 60 * 1000;

export function isWeatherRecordExpired(
  record: ShelterWeatherRecord | undefined,
  now = Date.now(),
): boolean {
  if (!record || record.freshness !== "stale") return false;
  const ageBasis = record.lastSuccessAt ?? record.forecast?.fetchedAt;
  return typeof ageBasis === "number" && now - ageBasis > STALE_WEATHER_EXPIRY_MS;
}

export function resolveShelterMinTemp(
  record: ShelterWeatherRecord | undefined,
  legacyGlobalLow: number | undefined,
  now = Date.now(),
): ThermalResolution {
  if (record && isWeatherRecordExpired(record, now)) {
    return {
      minTempC: null,
      source: "none",
      freshness: "stale",
    };
  }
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
  itemCategory?: string,
  now = Date.now(),
): MatchWeatherDecision {
  const thermal = resolveShelterMinTemp(record, legacyGlobalLow, now);
  const policy = getItemThermalPolicy(itemCategory);
  const { warmthGateC, warmthMinScoreC } = config.coldThresholds;
  const coldGate =
    policy.applyColdGate &&
    thermal.minTempC !== null &&
    thermal.minTempC <= warmthGateC;
  const scoreBoostActive =
    thermal.minTempC !== null && thermal.minTempC <= warmthMinScoreC;
  const requiredWarmth = isRedirect
    ? needWarmth
    : Math.max(needWarmth, coldGate ? 4 : 1);
  const eligible = lotWarmth >= requiredWarmth;
  const scoreBoost = scoreBoostActive ? lotWarmth * policy.scoreMultiplier : 0;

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
