import React from "react";
import { useI18n } from "../../i18n/context";
import { fmtTemp } from "./WeatherBadge";

export type TempChartDatum = {
  date: string;
  minTempC: number | null;
  maxTempC?: number | null;
};

/**
 * Pure visual bar chart scaled strictly from the backend-supplied daily series.
 * No hardcoded thresholds, warnings, or synthetic data points.
 */
export function DailyTempChart({ rows }: { rows: TempChartDatum[] }) {
  const { formatLocaleDate } = useI18n();
  const shown = rows.slice(0, 7);
  const valid = shown.filter(
    (r) => typeof r.minTempC === "number" && Number.isFinite(r.minTempC),
  );
  if (!valid.length) return null;

  const vals = valid.map((r) => r.minTempC as number);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(2, maxVal - minVal);
  const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) => {
    const out = formatLocaleDate(`${iso}T00:00:00`, opts);
    return out === "—" ? iso : out;
  };

  return (
    <div
      className="wx-chart"
      role="img"
      aria-label={`Daily minimum temperature outlook across ${shown.length} days`}
    >
      {shown.map((r) => {
        const hasVal = typeof r.minTempC === "number" && Number.isFinite(r.minTempC);
        const pct = hasVal
          ? Math.round(20 + (((r.minTempC as number) - minVal) / span) * 72)
          : 0;
        const shortDay = fmtDay(r.date, { weekday: "short" });
        const fullDay = fmtDay(r.date, { weekday: "short", day: "2-digit", month: "short" });
        return (
          <div className="wx-chart-col" key={r.date}>
            <span className="wx-chart-val">{fmtTemp(r.minTempC)}</span>
            <div className="wx-chart-track">
              <div
                className="wx-chart-bar"
                style={{ height: `${hasVal ? Math.max(12, Math.min(96, pct)) : 0}%` }}
                title={`${fullDay}: min ${fmtTemp(r.minTempC)}${
                  r.maxTempC != null ? `, max ${fmtTemp(r.maxTempC)}` : ""
                }`}
              />
            </div>
            <span className="wx-chart-day">{shortDay}</span>
          </div>
        );
      })}
    </div>
  );
}
