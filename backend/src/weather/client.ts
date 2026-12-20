import {
  CURRENT_VARIABLES,
  DAILY_VARIABLES,
  DEFAULT_WEATHER_CONFIG,
  HOURLY_VARIABLES,
  OPEN_METEO_ENDPOINT,
  type Coordinates,
  type NormalizedWeather,
  type WeatherConfig,
  type WeatherMetricsSnapshot,
} from "../../../packages/weather-types.ts";
import { normalizeOpenMeteo, roundGridCoord } from "./normalize.ts";
import { WeatherError, validateCoordinates, validateOpenMeteoPayload } from "./validate.ts";

const MAX_RETRY_AFTER_MS = 60_000;
const MAX_RETRY_WAIT_MS = 5_000;
const MAX_BACKOFF_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export function buildForecastUrl(lat: number, lng: number, config: WeatherConfig): string {
  const coords = validateCoordinates(lat, lng);
  const days = Number.isFinite(config.forecastDays)
    ? Math.min(16, Math.max(1, Math.trunc(config.forecastDays)))
    : DEFAULT_WEATHER_CONFIG.forecastDays;
  const url = new URL(OPEN_METEO_ENDPOINT);
  url.searchParams.set("latitude", String(coords.lat));
  url.searchParams.set("longitude", String(coords.lng));
  url.searchParams.set("current", CURRENT_VARIABLES.join(","));
  url.searchParams.set("hourly", HOURLY_VARIABLES.join(","));
  url.searchParams.set("daily", DAILY_VARIABLES.join(","));
  url.searchParams.set("temperature_unit", "celsius");
  url.searchParams.set("wind_speed_unit", "kmh");
  url.searchParams.set("precipitation_unit", "mm");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", String(days));
  url.searchParams.set("cell_selection", "land");
  return url.toString();
}

export function parseRetryAfterMs(header: string | null, now: number): number | undefined {
  const trimmed = header?.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? Math.min(MAX_RETRY_AFTER_MS, Math.max(0, seconds * 1000)) : undefined;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? Math.min(MAX_RETRY_AFTER_MS, Math.max(0, parsed - now)) : undefined;
}

export type OpenMeteoClientOptions = {
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  randomImpl?: () => number;
  nowImpl?: () => number;
  timeoutMs?: number;
  maxRetries?: number;
  baseBackoffMs?: number;
  cacheTtlMs?: number;
  logger?: (entry: Record<string, unknown>) => void;
};

export type FetchForecastResult = {
  weather: NormalizedWeather;
  cacheHit: boolean;
  dedupHit: boolean;
  latencyMs: number;
};

type CacheEntry = { weather: NormalizedWeather; expiresAt: number };

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function readErrorReason(res: Response): Promise<string> {
  try {
    const parsed: unknown = JSON.parse(await res.text());
    if (typeof parsed === "object" && parsed !== null && "reason" in parsed) {
      const reason = (parsed as Record<string, unknown>).reason;
      return typeof reason === "string" ? reason.trim() : "";
    }
    return "";
  } catch {
    return "";
  }
}

export class OpenMeteoClient {
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly randomImpl: () => number;
  private readonly nowImpl: () => number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly cacheTtlMs: number | undefined;
  private readonly logger: ((entry: Record<string, unknown>) => void) | undefined;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<NormalizedWeather>>();
  private readonly metrics: WeatherMetricsSnapshot = {
    fetchCount: 0, cacheHits: 0, dedupSaved: 0, errors: 0, lastErrorAt: null, lastLatencyMs: null,
  };

  constructor(options: OpenMeteoClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.randomImpl = options.randomImpl ?? Math.random;
    this.nowImpl = options.nowImpl ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.maxRetries = Math.max(0, Math.trunc(options.maxRetries ?? 2));
    this.baseBackoffMs = Math.max(0, options.baseBackoffMs ?? 250);
    this.cacheTtlMs = options.cacheTtlMs;
    this.logger = options.logger;
  }

  getMetrics(): WeatherMetricsSnapshot {
    return { ...this.metrics };
  }

  clearCache(): void {
    this.cache.clear();
  }

  async fetchForecast(
    lat: number,
    lng: number,
    config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
    options?: { force?: boolean },
  ): Promise<FetchForecastResult> {
    const force = options?.force === true;
    let coords: Coordinates;
    try {
      coords = validateCoordinates(lat, lng);
    } catch (err) {
      this.metrics.errors += 1;
      this.metrics.lastErrorAt = this.nowImpl();
      this.logger?.({
        event: "weather_fetch_error", gridKey: "invalid", latencyMs: 0,
        errorCode: err instanceof WeatherError ? err.code : "invalid_coordinates", attempt: 0,
      });
      throw err;
    }

    const grid = roundGridCoord(
      coords.lat,
      coords.lng,
      config.dedupGridDegrees,
      config.forecastDays,
      config.overnightStartHour,
      config.overnightEndHour,
      config.coldThresholds.exposureBelowC,
    );
    const ttlMs = this.cacheTtlMs ?? Math.max(0, config.refreshIntervalMinutes * 60_000);
    const now = this.nowImpl();
    const cached = force ? undefined : this.cache.get(grid.gridKey);
    if (cached && cached.expiresAt > now) {
      this.cache.delete(grid.gridKey);
      this.cache.set(grid.gridKey, cached);
      this.metrics.cacheHits += 1;
      this.logger?.({ event: "weather_cache_hit", gridKey: grid.gridKey, status: 200, latencyMs: 0 });
      return { weather: { ...cached.weather, requestedLocation: coords }, cacheHit: true, dedupHit: false, latencyMs: 0 };
    }
    if (!force && cached) this.cache.delete(grid.gridKey);

    const existing = force ? undefined : this.inflight.get(grid.gridKey);
    if (existing) {
      this.metrics.dedupSaved += 1;
      const waitStart = this.nowImpl();
      const weather = await existing;
      const latencyMs = Math.max(0, this.nowImpl() - waitStart);
      this.logger?.({ event: "weather_dedup_hit", gridKey: grid.gridKey, latencyMs });
      return { weather: { ...weather, requestedLocation: coords }, cacheHit: false, dedupHit: true, latencyMs };
    }

    const start = this.nowImpl();
    const run = async (): Promise<NormalizedWeather> => {
      try {
        return await this.executeFetch(grid.lat, grid.lng, coords, grid.gridKey, config, ttlMs);
      } finally {
        if (!force && this.inflight.get(grid.gridKey) === promise) {
          this.inflight.delete(grid.gridKey);
        }
      }
    };
    const promise = run();
    if (!force) this.inflight.set(grid.gridKey, promise);
    const weather = await promise;
    return { weather, cacheHit: false, dedupHit: false, latencyMs: Math.max(0, this.nowImpl() - start) };
  }

  private async executeFetch(
    gridLat: number, gridLng: number, requested: Coordinates, gridKey: string, config: WeatherConfig, ttlMs: number,
  ): Promise<NormalizedWeather> {
    const url = buildForecastUrl(gridLat, gridLng, config);
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      const attemptStart = this.nowImpl();
      this.metrics.fetchCount += 1;
      try {
        const res = await this.fetchOnce(url);
        const latencyMs = Math.max(0, this.nowImpl() - attemptStart);
        if (res.status === 429) {
          const retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"), this.nowImpl());
          throw new WeatherError("rate_limited", "Open-Meteo rate limit exceeded", true, 429, retryAfterMs);
        }
        if (res.status >= 500 && res.status <= 599) {
          throw new WeatherError("http_5xx", `Open-Meteo server error (${res.status})`, true, res.status);
        }
        if (!res.ok) {
          const reason = await readErrorReason(res);
          const msg = reason ? `Open-Meteo request failed (${res.status}): ${reason}` : `Open-Meteo request failed (${res.status})`;
          throw new WeatherError("http_4xx", msg, false, res.status);
        }
        const contentLen = Number(res.headers.get("content-length") ?? "0");
        if (Number.isFinite(contentLen) && contentLen > MAX_RESPONSE_BYTES) {
          throw new WeatherError("invalid_response", "Open-Meteo response exceeds size limit", false, res.status);
        }
        const text = await res.text();
        if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
          throw new WeatherError("invalid_response", "Open-Meteo response exceeds size limit", false, res.status);
        }
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          throw new WeatherError("malformed_json", "Open-Meteo returned malformed JSON", false, res.status);
        }
        const validated = validateOpenMeteoPayload(raw);
        const fetchedAt = this.nowImpl();
        const weather = normalizeOpenMeteo(validated, requested, config, fetchedAt);
        if (ttlMs > 0) this.setCacheEntry(gridKey, { weather, expiresAt: fetchedAt + ttlMs }, fetchedAt);
        this.metrics.lastLatencyMs = latencyMs;
        this.logger?.({ event: "weather_fetch_ok", gridKey, status: res.status, latencyMs, attempt: attempt + 1 });
        return weather;
      } catch (err) {
        const latencyMs = Math.max(0, this.nowImpl() - attemptStart);
        const wErr = err instanceof WeatherError
          ? err
          : new WeatherError("network", err instanceof Error ? err.message : "Network request failed", true);
        this.logger?.({
          event: "weather_fetch_error", gridKey, status: wErr.status, latencyMs, errorCode: wErr.code, attempt: attempt + 1,
        });
        if (wErr.retryable && attempt < this.maxRetries) {
          await this.sleepImpl(this.computeBackoffMs(attempt, wErr));
          continue;
        }
        this.metrics.errors += 1;
        this.metrics.lastErrorAt = this.nowImpl();
        this.metrics.lastLatencyMs = latencyMs;
        throw wErr;
      }
    }
    throw new WeatherError("network", "Exhausted retry attempts", true);
  }

  private async fetchOnce(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchImpl(url, { method: "GET", signal: controller.signal, headers: { Accept: "application/json" } });
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
        throw new WeatherError("timeout", `Open-Meteo request timed out after ${this.timeoutMs}ms`, true);
      }
      throw new WeatherError("network", err instanceof Error ? err.message : "Open-Meteo network error", true);
    } finally {
      clearTimeout(timer);
    }
  }

  private setCacheEntry(key: string, entry: CacheEntry, now: number): void {
    this.cache.delete(key);
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, v] of this.cache) {
        if (v.expiresAt <= now) this.cache.delete(k);
      }
      while (this.cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest === undefined) break;
        this.cache.delete(oldest);
      }
    }
    this.cache.set(key, entry);
  }

  private computeBackoffMs(attempt: number, err: WeatherError): number {
    if (err.retryAfterMs !== undefined) return Math.min(MAX_RETRY_WAIT_MS, Math.max(0, err.retryAfterMs));
    const cap = Math.min(MAX_BACKOFF_MS, this.baseBackoffMs * 2 ** attempt);
    const r = Math.min(1, Math.max(0, this.randomImpl()));
    return Math.min(MAX_RETRY_WAIT_MS, Math.round(cap * (0.5 + r * 0.5)));
  }
}
