import type {
  ColdRiskLevel,
  ShelterWeatherView,
} from "../../../packages/weather-types.ts";

export type WeatherAlertKind =
  | "risk_escalated"
  | "forecast_unavailable"
  | "forecast_stale"
  | "cold_drop"
  | "exposure_rising";

export type WeatherAlertStatus =
  | "active"
  | "updated"
  | "resolved"
  | "suppressed";

export type WeatherAlertSeverity = "info" | "warning" | "critical";

export type WeatherAlert = {
  dedupKey: string;
  siteId: string;
  siteName: string;
  kind: WeatherAlertKind;
  severity: WeatherAlertSeverity;
  status: WeatherAlertStatus;
  title: string;
  detail: string;
  timestamp: number;
  lastNotifiedAt?: number;
};

const DEFAULT_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
const RISK_RANK: Record<ColdRiskLevel, number> = {
  Unknown: -1,
  Normal: 0,
  Elevated: 1,
  High: 2,
  Critical: 3,
};

export type AlertTransitionInput = {
  siteId: string;
  siteName: string;
  previous?: {
    riskLevel: ColdRiskLevel;
    freshness: ShelterWeatherView["weather"]["freshness"];
    lowestTempC: number | null;
    coldExposureHours: number;
  };
  current: {
    riskLevel: ColdRiskLevel;
    freshness: ShelterWeatherView["weather"]["freshness"];
    lowestTempC: number | null;
    coldExposureHours: number;
  };
  existingAlerts?: WeatherAlert[];
  now?: number;
  cooldownMs?: number;
};

/**
 * Pure deduplicating weather-alert evaluator with explicit lifecycle:
 * created ("active"), "updated", "resolved", or "suppressed" (within cooldown).
 * Avoids sending identical alerts on repeated hourly refreshes.
 */
export function evaluateWeatherAlertTransitions(
  input: AlertTransitionInput,
): WeatherAlert[] {
  const {
    siteId,
    siteName,
    previous,
    current,
    existingAlerts = [],
    now = Date.now(),
    cooldownMs = DEFAULT_COOLDOWN_MS,
  } = input;

  const existingByKey = new Map<string, WeatherAlert>();
  for (const a of existingAlerts) existingByKey.set(a.dedupKey, a);

  const candidates: Array<{
    kind: WeatherAlertKind;
    severity: WeatherAlertSeverity;
    triggered: boolean;
    title: string;
    detail: string;
  }> = [];

  const prevRank = previous ? RISK_RANK[previous.riskLevel] : -1;
  const currRank = RISK_RANK[current.riskLevel];
  candidates.push({
    kind: "risk_escalated",
    severity: current.riskLevel === "Critical" ? "critical" : "warning",
    triggered: currRank >= 1 && (prevRank < currRank || currRank >= 2),
    title: `${siteName}: ${current.riskLevel} cold risk`,
    detail: previous
      ? `Risk changed from ${previous.riskLevel} to ${current.riskLevel}.`
      : `Current forecast indicates ${current.riskLevel} cold risk.`,
  });

  candidates.push({
    kind: "forecast_unavailable",
    severity: "warning",
    triggered:
      current.freshness === "unavailable" || current.freshness === "invalid",
    title: `${siteName}: Forecast ${current.freshness}`,
    detail:
      "Weather forecast is unavailable or invalid; do not treat as Normal risk.",
  });

  candidates.push({
    kind: "forecast_stale",
    severity: "warning",
    triggered: current.freshness === "stale",
    title: `${siteName}: Forecast stale`,
    detail: "Showing last saved forecast past the configured staleness window.",
  });

  const tempDropped =
    previous?.lowestTempC != null &&
    current.lowestTempC != null &&
    previous.lowestTempC - current.lowestTempC >= 2;
  candidates.push({
    kind: "cold_drop",
    severity:
      current.lowestTempC != null && current.lowestTempC <= 4
        ? "critical"
        : "warning",
    triggered: tempDropped,
    title: `${siteName}: Overnight temperature drop`,
    detail: tempDropped
      ? `Lowest forecast dropped from ${previous!.lowestTempC!.toFixed(1)}C to ${current.lowestTempC!.toFixed(1)}C.`
      : "No significant overnight drop.",
  });

  const exposureRose =
    previous != null &&
    current.coldExposureHours - previous.coldExposureHours >= 2;
  candidates.push({
    kind: "exposure_rising",
    severity: "info",
    triggered: exposureRose,
    title: `${siteName}: Cold exposure duration increasing`,
    detail: exposureRose
      ? `Expected cold exposure rose from ${previous!.coldExposureHours}h to ${current.coldExposureHours}h.`
      : "Exposure duration stable.",
  });

  const results: WeatherAlert[] = [];
  for (const c of candidates) {
    const dedupKey = `${siteId}:${c.kind}`;
    const existing = existingByKey.get(dedupKey);

    if (!c.triggered) {
      if (existing && existing.status !== "resolved") {
        results.push({
          ...existing,
          status: "resolved",
          detail: `Resolved: ${existing.title}`,
          timestamp: now,
        });
      }
      continue;
    }

    if (!existing || existing.status === "resolved") {
      results.push({
        dedupKey,
        siteId,
        siteName,
        kind: c.kind,
        severity: c.severity,
        status: "active",
        title: c.title,
        detail: c.detail,
        timestamp: now,
        lastNotifiedAt: now,
      });
      continue;
    }

    const lastSent = existing.lastNotifiedAt ?? existing.timestamp;
    const withinCooldown = now - lastSent < cooldownMs;
    const detailChanged =
      existing.detail !== c.detail || existing.severity !== c.severity;

    if (withinCooldown && !detailChanged) {
      results.push({
        ...existing,
        status: "suppressed",
        timestamp: now,
      });
    } else if (withinCooldown && existing.severity === c.severity) {
      results.push({
        ...existing,
        status: "suppressed",
        detail: c.detail,
        timestamp: now,
      });
    } else {
      results.push({
        ...existing,
        severity: c.severity,
        status: "updated",
        title: c.title,
        detail: c.detail,
        timestamp: now,
        lastNotifiedAt: now,
      });
    }
  }

  return results;
}

/** Derive deduplicated live weather alerts from current shelter views. */
export function deriveActiveWeatherAlerts(
  views: ShelterWeatherView[],
  now = Date.now(),
): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  for (const v of views) {
    const next = evaluateWeatherAlertTransitions({
      siteId: v.siteId,
      siteName: v.siteName,
      current: {
        riskLevel: v.risk.level,
        freshness: v.weather.freshness,
        lowestTempC: v.risk.lowestTempC,
        coldExposureHours: v.risk.coldExposureHours,
      },
      now,
    });
    alerts.push(...next.filter((a) => a.status === "active" || a.status === "updated"));
  }
  const sevRank: Record<WeatherAlertSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  return alerts.sort(
    (a, b) => sevRank[a.severity] - sevRank[b.severity] || a.siteName.localeCompare(b.siteName),
  );
}
