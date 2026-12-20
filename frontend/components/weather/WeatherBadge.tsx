import React from "react";
import {
  OPEN_METEO_ATTRIBUTION_TEXT,
  OPEN_METEO_ATTRIBUTION_URL,
  type ColdRiskLevel,
  type Coordinates,
  type WeatherFreshness,
} from "../../../packages/weather-types";

const WMO_LABELS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snowfall",
  73: "Moderate snowfall",
  75: "Heavy snowfall",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Severe hail thunderstorm",
};

const RISK_ORDER: Record<ColdRiskLevel, number> = {
  Critical: 4,
  High: 3,
  Elevated: 2,
  Normal: 1,
  Unknown: 0,
};

export function riskSeverity(level: ColdRiskLevel): number {
  return RISK_ORDER[level] ?? 0;
}

export function wmoLabel(code: number | null | undefined): string {
  if (typeof code !== "number" || !Number.isFinite(code)) return "Unknown";
  return WMO_LABELS[Math.round(code)] || `Code ${Math.round(code)}`;
}

export function fmtTemp(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  return `${(Math.round(value * 10) / 10).toFixed(1)}°C`;
}

export function fmtWind(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "--";
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} km/h`;
}

export function fmtClock(ts: number | string | null | undefined): string {
  if (ts === null || ts === undefined || ts === "") return "--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtCoord(coord: Coordinates | null | undefined): string {
  if (!coord || !Number.isFinite(coord.lat) || !Number.isFinite(coord.lng)) {
    return "--";
  }
  return `${coord.lat.toFixed(3)}, ${coord.lng.toFixed(3)}`;
}

export function fmtDateShort(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
}

import { useI18n } from "../../i18n/context";
import { weatherStatusLabel } from "../ui/labels";

export function RiskBadge({ level }: { level: ColdRiskLevel }) {
  const { statusName } = useI18n();
  return (
    <span className={`wx-badge wx-risk-${level.toLowerCase()}`}>
      {statusName(`${level} risk`)}
    </span>
  );
}

export function FreshnessBadge({ freshness }: { freshness: WeatherFreshness }) {
  const { hi, statusName } = useI18n();
  if (freshness === "fresh") return null;
  return (
    <span className={`wx-badge wx-fresh-${freshness}`}>
      {hi ? statusName(freshness) : weatherStatusLabel(freshness)}
    </span>
  );
}

export function AttributionFooter({
  text = OPEN_METEO_ATTRIBUTION_TEXT,
  url = OPEN_METEO_ATTRIBUTION_URL,
}: {
  text?: string;
  url?: string;
}) {
  const { t } = useI18n();
  return (
    <div className="wx-attribution" role="contentinfo">
      <span>
        <a href={url} target="_blank" rel="noopener noreferrer">
          {text}
        </a>
      </span>
      <small>
        {t(
          "Blanket planning guidance only; verify conditions with local shelter staff.",
          "केवल कंबल योजना मार्गदर्शन हेतु; स्थानीय आश्रय स्थल कर्मियों से स्थिति की पुष्टि करें।",
        )}
      </small>
    </div>
  );
}
