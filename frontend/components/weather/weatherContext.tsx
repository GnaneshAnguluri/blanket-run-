import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DEFAULT_WEATHER_CONFIG,
  type OrgWeatherSummary,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "../../../packages/weather-types";
import { fetchWeather } from "../../api";

export type WeatherContextValue = {
  summary: OrgWeatherSummary | null;
  weatherMap: Record<string, ShelterWeatherRecord>;
  weatherConfig: WeatherConfig | undefined;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  notifyUpdated: (next?: OrgWeatherSummary) => void;
};

export function buildWeatherMap(
  summary: OrgWeatherSummary | null | undefined,
): Record<string, ShelterWeatherRecord> {
  const map: Record<string, ShelterWeatherRecord> = {};
  for (const v of summary?.shelters ?? []) {
    if (v?.siteId && v.weather) map[v.siteId] = v.weather;
  }
  return map;
}

const EMPTY_WEATHER_CONTEXT: WeatherContextValue = {
  summary: null,
  weatherMap: {},
  weatherConfig: undefined,
  loading: false,
  error: null,
  reload: async () => {},
  notifyUpdated: () => {},
};

const WeatherContext = createContext<WeatherContextValue | null>(null);

export function WeatherProvider({
  enabled,
  boardVersion,
  children,
}: {
  enabled: boolean;
  boardVersion: number;
  children: React.ReactNode;
}) {
  const [summary, setSummary] = useState<OrgWeatherSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const id = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWeather();
      if (mountedRef.current && id === reqIdRef.current) {
        setSummary(res.summary ?? null);
      }
    } catch (e: unknown) {
      if (mountedRef.current && id === reqIdRef.current) {
        const msg =
          e instanceof Error && e.message
            ? e.message
            : "Could not load weather intelligence.";
        setError(msg);
      }
    } finally {
      if (mountedRef.current && id === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      reqIdRef.current++;
      setSummary(null);
      setError(null);
      setLoading(false);
      return;
    }
    void reload();
  }, [enabled, boardVersion, reload]);

  const notifyUpdated = useCallback(
    (next?: OrgWeatherSummary) => {
      if (!enabled) return;
      if (next !== undefined) {
        reqIdRef.current++;
        setSummary(next);
        setError(null);
        setLoading(false);
        return;
      }
      void reload();
    },
    [enabled, reload],
  );

  const weatherMap = useMemo(() => buildWeatherMap(summary), [summary]);
  const weatherConfig = useMemo<WeatherConfig | undefined>(() => {
    if (summary?.config) return summary.config;
    if (summary?.policy?.coldThresholds) {
      return {
        ...DEFAULT_WEATHER_CONFIG,
        coldThresholds: { ...summary.policy.coldThresholds },
      };
    }
    return undefined;
  }, [summary]);

  const value = useMemo<WeatherContextValue>(
    () => ({
      summary,
      weatherMap,
      weatherConfig,
      loading,
      error,
      reload,
      notifyUpdated,
    }),
    [summary, weatherMap, weatherConfig, loading, error, reload, notifyUpdated],
  );

  return (
    <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>
  );
}

export function useWeatherContext(): WeatherContextValue {
  return useContext(WeatherContext) ?? EMPTY_WEATHER_CONTEXT;
}
