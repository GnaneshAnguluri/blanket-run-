export const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
export const OPEN_METEO_ATTRIBUTION_TEXT = "Weather data by Open-Meteo.com";
export const OPEN_METEO_ATTRIBUTION_URL = "https://open-meteo.com/";

export const DAILY_VARIABLES = [
  "temperature_2m_min",
  "temperature_2m_max",
  "apparent_temperature_min",
  "apparent_temperature_max",
  "weather_code",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "precipitation_probability_max",
] as const;

export const HOURLY_VARIABLES = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "dew_point_2m",
  "wind_speed_10m",
  "weather_code",
] as const;

export const CURRENT_VARIABLES = [
  "temperature_2m",
  "apparent_temperature",
  "relative_humidity_2m",
  "wind_speed_10m",
  "weather_code",
] as const;

export type WeatherFreshness = "fresh" | "stale" | "unavailable" | "invalid";
export type ColdRiskLevel =
  | "Normal"
  | "Elevated"
  | "High"
  | "Critical"
  | "Unknown";
export type ProviderStatus =
  | "ok"
  | "error"
  | "missing_coords"
  | "invalid_response";

export type WeatherConfig = {
  forecastDays: number;
  refreshIntervalMinutes: number;
  staleAfterMinutes: number;
  overnightStartHour: number;
  overnightEndHour: number;
  dedupGridDegrees: number;
  coldThresholds: {
    exposureBelowC: number;
    elevatedMinC: number;
    highMinC: number;
    criticalMinC: number;
    warmthGateC: number;
    warmthMinScoreC: number;
    windChillPenaltyKmh: number;
  };
  blanketDemand: {
    perOccupantBaseline: number;
    extraPerRisk: Record<ColdRiskLevel, number>;
    sustainedExposureBonusHours: number;
  };
};

export const DEFAULT_WEATHER_CONFIG: WeatherConfig = {
  forecastDays: 7,
  refreshIntervalMinutes: 180,
  staleAfterMinutes: 360,
  overnightStartHour: 20,
  overnightEndHour: 7,
  dedupGridDegrees: 0.02,
  coldThresholds: {
    exposureBelowC: 10,
    elevatedMinC: 10,
    highMinC: 6,
    criticalMinC: 4,
    warmthGateC: 4,
    warmthMinScoreC: 6,
    windChillPenaltyKmh: 20,
  },
  blanketDemand: {
    perOccupantBaseline: 1,
    extraPerRisk: {
      Unknown: 0,
      Normal: 0,
      Elevated: 0.25,
      High: 0.5,
      Critical: 1,
    },
    sustainedExposureBonusHours: 6,
  },
};

export type Coordinates = { lat: number; lng: number };

export type CurrentConditions = {
  time: string;
  intervalSeconds: number | null;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  weatherCode: number | null;
};

export type DailyForecastPoint = {
  date: string;
  tempMinC: number | null;
  tempMaxC: number | null;
  apparentMinC: number | null;
  apparentMaxC: number | null;
  weatherCode: number | null;
  windSpeedMaxKmh: number | null;
  windGustsMaxKmh: number | null;
  precipitationProbMaxPct: number | null;
};

export type HourlyForecastPoint = {
  time: string;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  relativeHumidityPct: number | null;
  dewPointC: number | null;
  windSpeedKmh: number | null;
  weatherCode: number | null;
};

export type OvernightWindowSummary = {
  nightDate: string;
  startTime: string;
  endTime: string;
  minTempC: number | null;
  minApparentC: number | null;
  maxWindKmh: number | null;
  hoursBelowThreshold: number;
  sampleCount: number;
};

export type NormalizedWeather = {
  requestedLocation: Coordinates;
  gridLocation: Coordinates;
  elevationM: number | null;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  generationTimeMs: number | null;
  fetchedAt: number;
  forecastDays: number;
  current: CurrentConditions | null;
  daily: DailyForecastPoint[];
  hourly: HourlyForecastPoint[];
  overnightNights: OvernightWindowSummary[];
  coldestOvernight: OvernightWindowSummary | null;
  nullCount: number;
};

export type ShelterWeatherRecord = {
  id: string;
  scope: string;
  siteId: string;
  requestedLocation: Coordinates | null;
  gridLocation?: Coordinates;
  elevationM?: number | null;
  timezone?: string;
  forecast?: NormalizedWeather;
  freshness: WeatherFreshness;
  providerStatus: ProviderStatus;
  lastAttemptAt?: number;
  lastSuccessAt?: number;
  lastError?: string;
  consecutiveFailures: number;
};

export type ColdRiskAssessment = {
  level: ColdRiskLevel;
  score: number;
  forecastPeriod: string | null;
  lowestTempC: number | null;
  lowestApparentC: number | null;
  coldExposureHours: number;
  factors: string[];
  confidence: "high" | "medium" | "low";
  dataQuality: WeatherFreshness;
  calculatedAt: number;
  disclaimer: string;
};

export type BlanketDemandRecommendation = {
  siteId: string;
  shelterName: string;
  item: "Blanket";
  currentUsableStock: number;
  reservedStock: number;
  incomingStock: number;
  deliveredStock: number;
  approvedDemand: number;
  currentShortage: number;
  forecastAdditionalDemand: number;
  suggestedAdditional: number;
  occupancy: number | null;
  coldRisk: ColdRiskLevel;
  reasons: string[];
  calculatedAt: number;
};

export type ShelterWeatherView = {
  siteId: string;
  siteName: string;
  ward: string;
  status: string;
  weather: ShelterWeatherRecord;
  risk: ColdRiskAssessment;
  recommendation: BlanketDemandRecommendation;
};

export type WeatherMetricsSnapshot = {
  fetchCount: number;
  cacheHits: number;
  dedupSaved: number;
  errors: number;
  lastErrorAt: number | null;
  lastLatencyMs: number | null;
};

export type WeatherAlertSummary = {
  dedupKey: string;
  siteId: string;
  siteName: string;
  kind:
    | "risk_escalated"
    | "forecast_unavailable"
    | "forecast_stale"
    | "cold_drop"
    | "exposure_rising";
  severity: "info" | "warning" | "critical";
  status: "active" | "updated" | "resolved" | "suppressed";
  title: string;
  detail: string;
  timestamp: number;
};

export type OrgWeatherSummary = {
  scope: string;
  attribution: { text: string; url: string };
  config?: WeatherConfig;
  policy?: { coldThresholds: WeatherConfig["coldThresholds"] };
  shelters: ShelterWeatherView[];
  alerts?: WeatherAlertSummary[];
  stats: {
    total: number;
    fresh: number;
    stale: number;
    unavailable: number;
    invalid: number;
    criticalCount: number;
    highCount: number;
    lastRefreshAt: number | null;
    orgUsableBlanketStock: number;
  };
  metrics?: WeatherMetricsSnapshot;
};

export type WeatherRefreshSummary = {
  scope: string;
  total: number;
  fetched: number;
  cacheHits: number;
  dedupSaved: number;
  skipped: number;
  failed: number;
  missingCoords: number;
};
