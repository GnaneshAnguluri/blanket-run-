import {
  type OrgWeatherSummary,
  type ShelterWeatherRecord,
  type WeatherConfig,
  type WeatherMetricsSnapshot,
  type WeatherRefreshSummary,
} from "../../../packages/weather-types.ts";
import type { Person, State } from "../../../packages/shared.ts";
import { authorize } from "../auth.ts";
import { Problem } from "../domain.ts";
import type { OpenMeteoClient } from "./client.ts";
import { type WeatherStore, refreshOrgWeather } from "./persistence.ts";
import {
  buildOrgWeatherSummary,
  buildWeatherMap,
  loadSafeConfig,
  mergeWeatherConfig,
} from "./service.ts";

export async function loadWeatherMatchContext(
  scope: string,
  store: WeatherStore,
  now = Date.now(),
): Promise<{
  weatherMap: Record<string, ShelterWeatherRecord>;
  weatherConfig: WeatherConfig;
}> {
  const [rawRecords, storedConfig] = await Promise.all([
    store.listOrgWeather(scope),
    store.getWeatherConfig(scope),
  ]);
  const records = rawRecords.filter((r) => r.scope === scope);
  const weatherConfig = loadSafeConfig(storedConfig);
  return {
    weatherMap: buildWeatherMap(records, weatherConfig, now),
    weatherConfig,
  };
}

export async function handleWeatherGet(
  s: State,
  p: Person,
  store: WeatherStore,
  metrics?: WeatherMetricsSnapshot,
  now = Date.now(),
): Promise<{ status: number; summary: OrgWeatherSummary }> {
  authorize(p, s, "weather_read");
  const summary = await buildOrgWeatherSummary(s, p, store, metrics, now);
  return { status: 200, summary };
}

export async function handleWeatherRefresh(
  s: State,
  p: Person,
  store: WeatherStore,
  client: OpenMeteoClient,
  force = false,
  now = Date.now(),
): Promise<{ status: number; refresh: WeatherRefreshSummary }> {
  authorize(p, s, "weather_refresh");
  if (s.scope !== p.scope) {
    throw new Problem("Outside your organization", 403);
  }
  const refresh = await refreshOrgWeather({
    scope: s.scope,
    sites: s.sites,
    store,
    client,
    now,
    force,
  });
  return { status: 200, refresh };
}

export async function handleWeatherConfig(
  s: State,
  p: Person,
  store: WeatherStore,
  body: Record<string, unknown>,
): Promise<{ status: number; config: WeatherConfig }> {
  authorize(p, s, "weather_config");
  if (s.scope !== p.scope) {
    throw new Problem("Outside your organization", 403);
  }
  const base = loadSafeConfig(await store.getWeatherConfig(s.scope));
  const next = mergeWeatherConfig(base, body as Partial<WeatherConfig>);
  await store.putWeatherConfig(s.scope, next);
  return { status: 200, config: next };
}

export async function dispatchWeatherRoute(params: {
  path: string;
  method?: string;
  s: State;
  p: Person;
  body?: Record<string, unknown>;
  store: WeatherStore;
  client: OpenMeteoClient;
}): Promise<{ status: number; [key: string]: unknown } | null> {
  const { path, method, s, p, body, store, client } = params;
  if (path === "/api/weather" && method === "GET") {
    return handleWeatherGet(s, p, store, client.getMetrics());
  }
  if (path === "/api/weather/refresh" && method === "POST") {
    return handleWeatherRefresh(s, p, store, client, body?.force === true);
  }
  if (path === "/api/weather/config" && method === "POST") {
    return handleWeatherConfig(s, p, store, body ?? {});
  }
  return null;
}
