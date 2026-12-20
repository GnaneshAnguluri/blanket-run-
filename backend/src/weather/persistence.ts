import { isActiveSite, type Site } from "../../../packages/shared.ts";
import {
  DEFAULT_WEATHER_CONFIG,
  type Coordinates,
  type NormalizedWeather,
  type ProviderStatus,
  type ShelterWeatherRecord,
  type WeatherConfig,
  type WeatherFreshness,
  type WeatherRefreshSummary,
} from "../../../packages/weather-types.ts";
import type { OpenMeteoClient } from "./client.ts";
import { roundGridCoord } from "./normalize.ts";
import { WeatherError, validateCoordinates } from "./validate.ts";

export interface WeatherStore {
  getShelterWeather(scope: string, siteId: string): Promise<ShelterWeatherRecord | undefined>;
  listOrgWeather(scope: string): Promise<ShelterWeatherRecord[]>;
  putShelterWeather(record: ShelterWeatherRecord): Promise<void>;
  getGridCache(gridKey: string): Promise<NormalizedWeather | undefined>;
  putGridCache(gridKey: string, weather: NormalizedWeather, ttlSeconds: number): Promise<void>;
  getWeatherConfig(scope: string): Promise<WeatherConfig | undefined>;
  putWeatherConfig(scope: string, config: WeatherConfig): Promise<void>;
}

const COORD_EPSILON = 1e-6;
const MAX_ERROR_LENGTH = 200;
const MAX_CACHE_ENTRIES = 500;
const REFRESH_CONCURRENCY = 5;
const REFRESH_DEADLINE_MS = 22_000;
type RefreshOutcome = "fetched" | "cache" | "dedup" | "failed";
const inFlightRefreshes = new Map<string, Promise<RefreshOutcome>>();
const clone = <T>(v: T): T => structuredClone(v);
const sameCoords = (a: Coordinates | null | undefined, b: Coordinates): boolean =>
  !!a && Math.abs(a.lat - b.lat) <= COORD_EPSILON && Math.abs(a.lng - b.lng) <= COORD_EPSILON;
const sanitizeError = (err: unknown): string =>
  (err instanceof Error && err.message ? err.message : "Weather refresh failed")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, MAX_ERROR_LENGTH);
const isInvalidPayloadError = (err: unknown): boolean =>
  err instanceof WeatherError && (err.code === "invalid_response" || err.code === "malformed_json");

function resolveEffectiveConfig(stored?: WeatherConfig): WeatherConfig {
  if (!stored) return DEFAULT_WEATHER_CONFIG;
  return {
    ...DEFAULT_WEATHER_CONFIG,
    ...stored,
    coldThresholds: { ...DEFAULT_WEATHER_CONFIG.coldThresholds, ...stored.coldThresholds },
    blanketDemand: {
      ...DEFAULT_WEATHER_CONFIG.blanketDemand,
      ...stored.blanketDemand,
      extraPerRisk: {
        ...DEFAULT_WEATHER_CONFIG.blanketDemand.extraPerRisk,
        ...stored.blanketDemand?.extraPerRisk,
      },
    },
  };
}

export function computeFreshness(
  record: ShelterWeatherRecord,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
  now = Date.now(),
): WeatherFreshness {
  if (record.providerStatus === "missing_coords") return "unavailable";
  if (record.providerStatus === "invalid_response" && !record.forecast) return "invalid";
  if (!record.forecast || !record.lastSuccessAt) return "unavailable";
  return now - record.lastSuccessAt > config.staleAfterMinutes * 60_000 ? "stale" : "fresh";
}

export class MemoryWeatherStore implements WeatherStore {
  private records = new Map<string, ShelterWeatherRecord>();
  private gridCache = new Map<string, { weather: NormalizedWeather; expiresAt: number }>();
  private configs = new Map<string, WeatherConfig>();
  private rk = (scope: string, siteId: string) => `${scope}\0${siteId}`;

  async getShelterWeather(scope: string, siteId: string) {
    const rec = this.records.get(this.rk(scope, siteId));
    return rec ? clone(rec) : undefined;
  }
  async listOrgWeather(scope: string) {
    return [...this.records.values()].filter((r) => r.scope === scope).map(clone);
  }
  async putShelterWeather(record: ShelterWeatherRecord) {
    this.records.set(this.rk(record.scope, record.siteId), clone(record));
  }
  async getGridCache(gridKey: string) {
    const entry = this.gridCache.get(gridKey);
    if (!entry) return undefined;
    if (Date.now() >= entry.expiresAt) {
      this.gridCache.delete(gridKey);
      return undefined;
    }
    this.gridCache.delete(gridKey);
    this.gridCache.set(gridKey, entry);
    return clone(entry.weather);
  }
  async putGridCache(gridKey: string, weather: NormalizedWeather, ttlSeconds: number) {
    const now = Date.now();
    this.gridCache.delete(gridKey);
    if (this.gridCache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, v] of this.gridCache) {
        if (now >= v.expiresAt) this.gridCache.delete(k);
      }
      while (this.gridCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.gridCache.keys().next().value;
        if (oldest === undefined) break;
        this.gridCache.delete(oldest);
      }
    }
    this.gridCache.set(gridKey, { weather: clone(weather), expiresAt: now + ttlSeconds * 1000 });
  }
  async getWeatherConfig(scope: string) {
    const cfg = this.configs.get(scope);
    return cfg ? clone(cfg) : undefined;
  }
  async putWeatherConfig(scope: string, config: WeatherConfig) {
    this.configs.set(scope, clone(config));
  }
}

type GridFetchResult = {
  weather: NormalizedWeather;
  source: "fetched" | "cache";
  lastSuccessAt: number;
};

async function refreshSingleShelter(params: {
  scope: string;
  site: Site;
  coords: Coordinates;
  existing?: ShelterWeatherRecord;
  config: WeatherConfig;
  store: WeatherStore;
  client: OpenMeteoClient;
  gridResults: Map<string, Promise<GridFetchResult>>;
  now: number;
  force: boolean;
}): Promise<RefreshOutcome> {
  const { scope, site, coords, existing, config, store, client, gridResults, now, force } = params;
  const grid = roundGridCoord(
    coords.lat,
    coords.lng,
    config.dedupGridDegrees,
    config.forecastDays,
    config.overnightStartHour,
    config.overnightEndHour,
    config.coldThresholds.exposureBelowC,
  );
  const ttlSec = Math.max(60, Math.floor(config.refreshIntervalMinutes * 60));

  try {
    let gridPromise = gridResults.get(grid.gridKey);
    let outcome: RefreshOutcome;
    if (gridPromise) {
      outcome = "dedup";
    } else {
      gridPromise = (async (): Promise<GridFetchResult> => {
        if (!force) {
          const cached = await store.getGridCache(grid.gridKey);
          if (cached) {
            const cachedAt =
              Number.isFinite(cached.fetchedAt) && cached.fetchedAt > 0 && cached.fetchedAt <= now
                ? cached.fetchedAt
                : now;
            return { weather: cached, source: "cache", lastSuccessAt: cachedAt };
          }
        }
        const fetched = await client.fetchForecast(grid.lat, grid.lng, config, { force });
        // Store grid-rounded coordinates only so the shared cache holds no shelter PII.
        const rounded = { ...fetched.weather, requestedLocation: { lat: grid.lat, lng: grid.lng } };
        await store.putGridCache(grid.gridKey, rounded, ttlSec).catch((e) => {
          console.warn("weather_grid_cache_write_failed", e instanceof Error ? e.name : "unknown");
        });
        const fetchedAt =
          Number.isFinite(rounded.fetchedAt) && rounded.fetchedAt > 0 && rounded.fetchedAt <= now
            ? rounded.fetchedAt
            : now;
        return { weather: rounded, source: "fetched", lastSuccessAt: fetchedAt };
      })();
      gridResults.set(grid.gridKey, gridPromise);
      gridPromise.catch(() => {
        if (gridResults.get(grid.gridKey) === gridPromise) gridResults.delete(grid.gridKey);
      });
      outcome = "fetched";
    }
    const { weather, source, lastSuccessAt: leaderSuccessAt } = await gridPromise;
    if (outcome !== "dedup") outcome = source;
    const lastSuccessAt =
      Number.isFinite(leaderSuccessAt) && leaderSuccessAt > 0 && leaderSuccessAt <= now
        ? leaderSuccessAt
        : now;
    const next: ShelterWeatherRecord = {
      id: site.id,
      scope,
      siteId: site.id,
      requestedLocation: coords,
      gridLocation: weather.gridLocation,
      elevationM: weather.elevationM,
      timezone: weather.timezone,
      forecast: { ...weather, requestedLocation: coords },
      freshness: "fresh",
      providerStatus: "ok",
      lastAttemptAt: now,
      lastSuccessAt,
      consecutiveFailures: 0,
    };
    next.freshness = computeFreshness(next, config, now);
    await store.putShelterWeather(next);
    return outcome;
  } catch (err) {
    const providerStatus: ProviderStatus = isInvalidPayloadError(err) ? "invalid_response" : "error";
    const preserved: ShelterWeatherRecord = {
      ...existing,
      id: site.id,
      scope,
      siteId: site.id,
      requestedLocation: existing?.forecast ? (existing.requestedLocation ?? coords) : coords,
      freshness: "unavailable",
      providerStatus,
      lastAttemptAt: now,
      lastError: sanitizeError(err),
      consecutiveFailures: (existing?.consecutiveFailures ?? 0) + 1,
    };
    preserved.freshness = computeFreshness(preserved, config, now);
    await store.putShelterWeather(preserved).catch((e) => {
      console.warn("weather_error_record_write_failed", e instanceof Error ? e.name : "unknown");
    });
    return "failed";
  }
}

export async function refreshOrgWeather(params: {
  scope: string;
  sites: Site[];
  store: WeatherStore;
  client: OpenMeteoClient;
  now?: number;
  force?: boolean;
}): Promise<WeatherRefreshSummary> {
  const { scope, sites, store, client, now = Date.now(), force = false } = params;
  const config = resolveEffectiveConfig(await store.getWeatherConfig(scope));
  const activeShelters = sites.filter((s) => s.scope === scope && s.kind === "shelter" && isActiveSite(s));
  const summary: WeatherRefreshSummary = {
    scope, total: activeShelters.length, fetched: 0, cacheHits: 0,
    dedupSaved: 0, skipped: 0, failed: 0, missingCoords: 0,
  };
  const gridResults = new Map<string, Promise<GridFetchResult>>();
  const minIntervalMs = config.refreshIntervalMinutes * 60_000;
  const deadlineAt = Date.now() + REFRESH_DEADLINE_MS;
  let nextIdx = 0;

  const processSite = async (site: Site): Promise<void> => {
    if (Date.now() >= deadlineAt) {
      summary.skipped += 1;
      return;
    }
    let existing: ShelterWeatherRecord | undefined;
    try {
      existing = await store.getShelterWeather(scope, site.id);
    } catch {
      summary.failed += 1;
      return;
    }
    let coords: Coordinates;
    try {
      coords = validateCoordinates(site.lat, site.lng);
    } catch (err) {
      const missing: ShelterWeatherRecord = {
        id: site.id, scope, siteId: site.id, requestedLocation: null,
        freshness: "unavailable", providerStatus: "missing_coords",
        lastAttemptAt: now, lastError: sanitizeError(err),
        consecutiveFailures: (existing?.consecutiveFailures ?? 0) + 1,
      };
      try {
        await store.putShelterWeather(missing);
        summary.missingCoords += 1;
      } catch {
        summary.failed += 1;
      }
      return;
    }
    const isRecent =
      !force &&
      !!existing?.forecast &&
      !!existing.lastSuccessAt &&
      existing.providerStatus !== "missing_coords" &&
      sameCoords(existing.requestedLocation, coords) &&
      now - existing.lastSuccessAt < minIntervalMs;
    if (isRecent) {
      summary.skipped += 1;
      return;
    }
    const flightKey = `${scope}:${site.id}`;
    const running = inFlightRefreshes.get(flightKey);
    if (running) {
      await running.catch(() => {});
      summary.skipped += 1;
      return;
    }
    const flight = refreshSingleShelter({ scope, site, coords, existing, config, store, client, gridResults, now, force });
    inFlightRefreshes.set(flightKey, flight);
    let outcome: RefreshOutcome;
    try {
      outcome = await flight;
    } finally {
      inFlightRefreshes.delete(flightKey);
    }
    if (outcome === "fetched") summary.fetched += 1;
    else if (outcome === "cache") summary.cacheHits += 1;
    else if (outcome === "dedup") summary.dedupSaved += 1;
    else summary.failed += 1;
  };

  const workers = Array.from(
    { length: Math.min(REFRESH_CONCURRENCY, activeShelters.length) },
    async () => {
      while (nextIdx < activeShelters.length) {
        const idx = nextIdx++;
        await processSite(activeShelters[idx]);
      }
    },
  );
  await Promise.all(workers);
  return summary;
}
