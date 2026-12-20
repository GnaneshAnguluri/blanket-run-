import React from "react";
import { fmtDateShort, fmtTemp } from "./WeatherBadge";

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
  const valid = rows.filter(
    (r) => typeof r.minTempC === "number" && Number.isFinite(r.minTempC),
  );
  if (!valid.length) return null;

  const vals = valid.map((r) => r.minTempC as number);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(2, maxVal - minVal);

  return (
    <div
      className="wx-chart"
      role="img"
      aria-label={`Daily minimum temperature outlook across ${rows.length} days`}
    >
      {rows.slice(0, 7).map((r) => {
        const hasVal = typeof r.minTempC === "number" && Number.isFinite(r.minTempC);
        const pct = hasVal
          ? Math.round(20 + (((r.minTempC as number) - minVal) / span) * 72)
          : 0;
        const shortDay = fmtDateShort(r.date).split(",")[0] || r.date;
        return (
          <div className="wx-chart-col" key={r.date}>
            <span className="wx-chart-val">{fmtTemp(r.minTempC)}</span>
            <div className="wx-chart-track">
              <div
                className="wx-chart-bar"
                style={{ height: `${hasVal ? Math.max(12, Math.min(96, pct)) : 0}%` }}
                title={`${fmtDateShort(r.date)}: min ${fmtTemp(r.minTempC)}${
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
