import { z } from "zod";
import { isActiveSite, userSiteIds, type Person, type Site, type State } from "../../../packages/shared.ts";
import {
  DEFAULT_WEATHER_CONFIG,
  OPEN_METEO_ATTRIBUTION_TEXT,
  OPEN_METEO_ATTRIBUTION_URL,
  type ColdRiskLevel,
  type OrgWeatherSummary,
  type ShelterWeatherRecord,
  type ShelterWeatherView,
  type WeatherConfig,
  type WeatherMetricsSnapshot,
} from "../../../packages/weather-types.ts";
import { Problem } from "../domain.ts";
import {
  calculateShelterBlanketDemand,
  computeOrgUsableBlanketStock,
} from "./demand.ts";
import { deriveActiveWeatherAlerts } from "./alerts.ts";
import { computeFreshness, type WeatherStore } from "./persistence.ts";
import { assessShelterColdRisk } from "./risk.ts";

const extraRiskValue = z.number().finite().min(0).max(5);
const thresholdTemp = z.number().finite().min(-30).max(30);

export const weatherConfigSchema = z
  .object({
    forecastDays: z.number().int().min(1).max(16),
    refreshIntervalMinutes: z.number().int().min(60).max(1440),
    staleAfterMinutes: z.number().int().min(120).max(4320),
    overnightStartHour: z.number().int().min(17).max(23),
    overnightEndHour: z.number().int().min(4).max(11),
    dedupGridDegrees: z.number().finite().min(0.005).max(0.1),
    coldThresholds: z.object({
      exposureBelowC: thresholdTemp,
      elevatedMinC: thresholdTemp,
      highMinC: thresholdTemp,
      criticalMinC: thresholdTemp,
      warmthGateC: thresholdTemp,
      warmthMinScoreC: thresholdTemp,
      windChillPenaltyKmh: z.number().finite().min(0).max(150),
    }),
    blanketDemand: z.object({
      perOccupantBaseline: z.number().finite().min(0).max(10),
      extraPerRisk: z.object({
        Unknown: extraRiskValue,
        Normal: extraRiskValue,
        Elevated: extraRiskValue,
        High: extraRiskValue,
        Critical: extraRiskValue,
      }),
      sustainedExposureBonusHours: z.number().int().min(0).max(24),
    }),
  })
  .refine((cfg) => cfg.staleAfterMinutes >= cfg.refreshIntervalMinutes, {
    message: "staleAfterMinutes must be >= refreshIntervalMinutes",
  })
  .refine(
    (cfg) =>
      cfg.coldThresholds.criticalMinC <= cfg.coldThresholds.highMinC &&
      cfg.coldThresholds.highMinC <= cfg.coldThresholds.elevatedMinC,
    {
      message: "Cold thresholds must satisfy critical <= high <= elevated",
    },
  )
  .refine(
    (cfg) => cfg.coldThresholds.warmthGateC <= cfg.coldThresholds.warmthMinScoreC,
    {
      message: "warmthGateC must be <= warmthMinScoreC",
    },
  );

const RISK_SEVERITY_ORDER: Record<ColdRiskLevel, number> = {
  Critical: 0,
  High: 1,
  Elevated: 2,
  Unknown: 3,
  Normal: 4,
};

export function mergeWeatherConfig(
  base: WeatherConfig,
  patch: Partial<WeatherConfig>,
): WeatherConfig {
  const merged: WeatherConfig = {
    ...base,
    ...patch,
    coldThresholds: { ...base.coldThresholds, ...(patch.coldThresholds ?? {}) },
    blanketDemand: {
      ...base.blanketDemand,
      ...(patch.blanketDemand ?? {}),
      extraPerRisk: {
        ...base.blanketDemand.extraPerRisk,
        ...(patch.blanketDemand?.extraPerRisk ?? {}),
      },
    },
  };
  const parsed = weatherConfigSchema.safeParse(merged);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid weather config";
    throw new Problem(`Invalid weather configuration: ${msg}`, 422);
  }
  return parsed.data;
}

export function buildWeatherMap(
  records: ShelterWeatherRecord[],
  config: WeatherConfig,
  now = Date.now(),
): Record<string, ShelterWeatherRecord> {
  const map: Record<string, ShelterWeatherRecord> = {};
  for (const record of records) {
    map[record.siteId] = { ...record, freshness: computeFreshness(record, config, now) };
  }
  return map;
}

export function loadSafeConfig(stored?: WeatherConfig): WeatherConfig {
  if (!stored) return structuredClone(DEFAULT_WEATHER_CONFIG);
  try {
    return mergeWeatherConfig(DEFAULT_WEATHER_CONFIG, stored);
  } catch {
    return structuredClone(DEFAULT_WEATHER_CONFIG);
  }
}

function placeholderRecord(scope: string, siteId: string): ShelterWeatherRecord {
  return {
    id: siteId,
    scope,
    siteId,
    requestedLocation: null,
    freshness: "unavailable",
    providerStatus: "error",
    consecutiveFailures: 0,
  };
}

function selectVisibleShelters(s: State, p: Person): Site[] {
  const orgShelters = s.sites.filter((site) => site.scope === s.scope && site.kind === "shelter");
  if (p.role === "admin") return orgShelters;
  if (p.role === "coordinator" || p.role === "point_manager") {
    return orgShelters.filter((site) => isActiveSite(site));
  }
  if (p.role === "shelter_staff") {
    const assigned = new Set(userSiteIds(p));
    return orgShelters.filter((site) => assigned.has(site.id));
  }
  throw new Problem("Access denied", 403);
}

function redactForPointManager(view: ShelterWeatherView): ShelterWeatherView {
  return {
    ...view,
    weather: {
      id: view.weather.id,
      scope: view.weather.scope,
      siteId: view.weather.siteId,
      requestedLocation: null,
      ...(view.weather.timezone ? { timezone: view.weather.timezone } : {}),
      freshness: view.weather.freshness,
      providerStatus: view.weather.providerStatus,
      ...(view.weather.lastSuccessAt ? { lastSuccessAt: view.weather.lastSuccessAt } : {}),
      consecutiveFailures: 0,
    },
    recommendation: { ...view.recommendation, occupancy: null },
  };
}

export async function buildOrgWeatherSummary(
  s: State,
  p: Person,
  store: WeatherStore,
  metrics?: WeatherMetricsSnapshot,
  now = Date.now(),
): Promise<OrgWeatherSummary> {
  if (p.role === "volunteer" || p.role === "system") throw new Problem("Access denied", 403);
  if (s.scope !== p.scope) throw new Problem("Outside your organization", 403);
  if (p.status && p.status !== "active") {
    throw new Problem(`Account is ${p.status}. Contact an administrator.`, 403);
  }

  const visibleSites = selectVisibleShelters(s, p);
  const config = loadSafeConfig(await store.getWeatherConfig(s.scope));
  const rawRecords = (await store.listOrgWeather(s.scope)).filter((r) => r.scope === s.scope);
  const weatherMap = buildWeatherMap(rawRecords, config, now);

  const orgUsableBlanketStock = computeOrgUsableBlanketStock(s);
  const views: ShelterWeatherView[] = visibleSites.map((site) => {
    const weather = weatherMap[site.id] ?? placeholderRecord(s.scope, site.id);
    const risk = assessShelterColdRisk(weather, config, now);
    const recommendation = calculateShelterBlanketDemand(
      site,
      s,
      risk,
      config,
      now,
      orgUsableBlanketStock,
    );
    const view: ShelterWeatherView = {
      siteId: site.id,
      siteName: site.name,
      ward: site.ward,
      status: site.status ?? "active",
      weather,
      risk,
      recommendation,
    };
    return p.role === "point_manager" ? redactForPointManager(view) : view;
  });

  views.sort(
    (a, b) =>
      RISK_SEVERITY_ORDER[a.risk.level] - RISK_SEVERITY_ORDER[b.risk.level] ||
      b.risk.score - a.risk.score ||
      a.siteName.localeCompare(b.siteName),
  );

  const stats = {
    total: views.length,
    fresh: 0,
    stale: 0,
    unavailable: 0,
    invalid: 0,
    criticalCount: 0,
    highCount: 0,
    lastRefreshAt: null as number | null,
    orgUsableBlanketStock,
  };
  for (const v of views) {
    stats[v.weather.freshness] += 1;
    if (v.risk.level === "Critical") stats.criticalCount += 1;
    else if (v.risk.level === "High") stats.highCount += 1;
    if (typeof v.weather.lastSuccessAt === "number") {
      stats.lastRefreshAt =
        stats.lastRefreshAt === null
          ? v.weather.lastSuccessAt
          : Math.max(stats.lastRefreshAt, v.weather.lastSuccessAt);
    }
  }

  const alerts =
    p.role === "point_manager" ? [] : deriveActiveWeatherAlerts(views, now);

  return {
    scope: s.scope,
    attribution: { text: OPEN_METEO_ATTRIBUTION_TEXT, url: OPEN_METEO_ATTRIBUTION_URL },
    ...(p.role === "admin" ? { config } : {}),
    ...(p.role === "coordinator" || p.role === "shelter_staff"
      ? { policy: { coldThresholds: { ...config.coldThresholds } } }
      : {}),
    shelters: views,
    alerts,
    stats,
    ...(p.role === "admin" && metrics ? { metrics } : {}),
  };
}
