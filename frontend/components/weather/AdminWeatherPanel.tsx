import React, { useEffect, useState } from "react";
import {
  DEFAULT_WEATHER_CONFIG,
  type OrgWeatherSummary,
  type WeatherConfig,
  type WeatherRefreshSummary,
} from "../../../packages/weather-types";
import { updateWeatherConfig } from "../../api";
import { FreshnessBadge, fmtClock, fmtCoord } from "./WeatherBadge";

type Draft = {
  forecastDays: string;
  refreshIntervalMinutes: string;
  staleAfterMinutes: string;
  overnightStartHour: string;
  overnightEndHour: string;
  criticalMinC: string;
  highMinC: string;
  elevatedMinC: string;
};

const toDraft = (c: WeatherConfig): Draft => ({
  forecastDays: String(c.forecastDays),
  refreshIntervalMinutes: String(c.refreshIntervalMinutes),
  staleAfterMinutes: String(c.staleAfterMinutes),
  overnightStartHour: String(c.overnightStartHour),
  overnightEndHour: String(c.overnightEndHour),
  criticalMinC: String(c.coldThresholds.criticalMinC),
  highMinC: String(c.coldThresholds.highMinC),
  elevatedMinC: String(c.coldThresholds.elevatedMinC),
});

export function AdminWeatherPanel({
  summary,
  refreshing,
  refreshResult,
  onRefresh,
  onConfigSaved,
}: {
  summary: OrgWeatherSummary;
  refreshing: boolean;
  refreshResult: WeatherRefreshSummary | null;
  onRefresh: () => void;
  onConfigSaved: (cfg: WeatherConfig) => void;
}) {
  const base = summary.config ?? DEFAULT_WEATHER_CONFIG;
  const [draft, setDraft] = useState<Draft>(() => toDraft(base));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(toDraft(summary.config ?? DEFAULT_WEATHER_CONFIG));
  }, [summary.config]);

  const setField = (k: keyof Draft, v: string) =>
    setDraft((prev) => ({ ...prev, [k]: v }));

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    setError("");
    try {
      const patch: Partial<WeatherConfig> = {
        forecastDays: Number(draft.forecastDays),
        refreshIntervalMinutes: Number(draft.refreshIntervalMinutes),
        staleAfterMinutes: Number(draft.staleAfterMinutes),
        overnightStartHour: Number(draft.overnightStartHour),
        overnightEndHour: Number(draft.overnightEndHour),
        coldThresholds: {
          ...base.coldThresholds,
          criticalMinC: Number(draft.criticalMinC),
          highMinC: Number(draft.highMinC),
          elevatedMinC: Number(draft.elevatedMinC),
        },
      };
      const res = await updateWeatherConfig(patch);
      onConfigSaved(res.config);
      setNotice("Weather configuration saved.");
    } catch (err: any) {
      setError(err?.message || "Could not update weather configuration.");
    } finally {
      setSaving(false);
    }
  }

  const { stats, metrics } = summary;
  const fields: Array<[keyof Draft, string, number, number, number]> = [
    ["forecastDays", "Forecast days (1-16)", 1, 16, 1],
    ["refreshIntervalMinutes", "Refresh interval (min)", 15, 1440, 5],
    ["staleAfterMinutes", "Stale after (min)", 30, 2880, 15],
    ["overnightStartHour", "Overnight start hour", 0, 23, 1],
    ["overnightEndHour", "Overnight end hour", 0, 23, 1],
    ["criticalMinC", "Critical min (°C)", -20, 30, 0.5],
    ["highMinC", "High min (°C)", -20, 30, 0.5],
    ["elevatedMinC", "Elevated min (°C)", -20, 35, 0.5],
  ];

  return (
    <article className="wx-root">
      <div className="between">
        <div>
          <h2>Admin weather coverage & health</h2>
          <small>Last refresh: {fmtClock(stats.lastRefreshAt)}</small>
        </div>
        <button
          type="button"
          className="primary"
          disabled={refreshing}
          onClick={onRefresh}
        >
          {refreshing ? "Refreshing..." : "Refresh forecasts"}
        </button>
      </div>

      {refreshResult && (
        <div className="notice">
          Refresh done: {refreshResult.fetched} fetched, {refreshResult.cacheHits}{" "}
          cache hits, {refreshResult.dedupSaved} dedup saved,{" "}
          {refreshResult.skipped} skipped, {refreshResult.failed} failed,{" "}
          {refreshResult.missingCoords} missing coords.
        </div>
      )}

      <div>
        <span className="wx-section-label">Org coverage</span>
        <div className="wx-kpis">
          <div className="wx-kpi"><small>Total</small><strong>{stats.total}</strong></div>
          <div className="wx-kpi wx-kpi-ok"><small>Fresh</small><strong>{stats.fresh}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>Stale</small><strong>{stats.stale}</strong></div>
          <div className="wx-kpi"><small>Unavailable</small><strong>{stats.unavailable}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>Invalid</small><strong>{stats.invalid}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>Critical</small><strong>{stats.criticalCount}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>High</small><strong>{stats.highCount}</strong></div>
        </div>
      </div>

      {metrics && (
        <div>
          <span className="wx-section-label">Open-Meteo usage metrics</span>
          <div className="wx-kpis">
            <div className="wx-kpi"><small>Fetch count</small><strong>{metrics.fetchCount}</strong></div>
            <div className="wx-kpi wx-kpi-ok"><small>Cache hits</small><strong>{metrics.cacheHits}</strong></div>
            <div className="wx-kpi"><small>Dedup saved</small><strong>{metrics.dedupSaved}</strong></div>
            <div className={`wx-kpi ${metrics.errors > 0 ? "wx-kpi-crit" : ""}`}>
              <small>Errors</small><strong>{metrics.errors}</strong>
            </div>
            <div className="wx-kpi">
              <small>Last latency</small>
              <strong>
                {metrics.lastLatencyMs != null
                  ? `${Math.round(metrics.lastLatencyMs)} ms`
                  : "--"}
              </strong>
            </div>
          </div>
        </div>
      )}

      <div>
        <span className="wx-section-label">Per-shelter feed health</span>
        <div className="wx-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Shelter</th>
                <th>Status</th>
                <th>Grid coord</th>
                <th>Timezone</th>
                <th>Last success</th>
                <th>Failures</th>
                <th>Last error</th>
              </tr>
            </thead>
            <tbody>
              {summary.shelters.map((v) => (
                <tr key={v.siteId}>
                  <td><b>{v.siteName}</b><small>{v.siteId}</small></td>
                  <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                  <td>{fmtCoord(v.weather.gridLocation)}</td>
                  <td>{v.weather.timezone || "--"}</td>
                  <td>{fmtClock(v.weather.lastSuccessAt)}</td>
                  <td>{v.weather.consecutiveFailures}</td>
                  <td>{v.weather.lastError || "--"}</td>
                </tr>
              ))}
              {summary.shelters.length === 0 && (
                <tr>
                  <td colSpan={7}>No active shelters configured.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form className="wx-block" onSubmit={saveConfig}>
        <span className="wx-section-label">Weather & cold-risk thresholds</span>
        {notice && <div className="notice">{notice}</div>}
        {error && <div className="warning">{error}</div>}
        <div className="wx-config-grid">
          {fields.map(([key, label, min, max, step]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={min}
                max={max}
                step={step}
                required
                value={draft[key]}
                onChange={(e) => setField(key, e.target.value)}
              />
            </label>
          ))}
        </div>
        <div className="row">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? "Saving..." : "Save config"}
          </button>
        </div>
      </form>
    </article>
  );
}
