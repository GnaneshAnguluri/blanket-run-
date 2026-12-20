import React, { useEffect, useState } from "react";
import {
  DEFAULT_WEATHER_CONFIG,
  type OrgWeatherSummary,
  type WeatherConfig,
  type WeatherRefreshSummary,
} from "../../../packages/weather-types";
import { updateWeatherConfig } from "../../api";
import { FreshnessBadge, fmtClock, fmtCoord } from "./WeatherBadge";
import { formatRefreshSummary, weatherStatusDescription } from "../ui/labels";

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
    setNotice("");
    setError("");
    const forecastDays = Number(draft.forecastDays);
    const refreshIntervalMinutes = Number(draft.refreshIntervalMinutes);
    const staleAfterMinutes = Number(draft.staleAfterMinutes);
    const overnightStartHour = Number(draft.overnightStartHour);
    const overnightEndHour = Number(draft.overnightEndHour);
    const criticalMinC = Number(draft.criticalMinC);
    const highMinC = Number(draft.highMinC);
    const elevatedMinC = Number(draft.elevatedMinC);

    if (!Number.isInteger(forecastDays) || forecastDays < 1 || forecastDays > 16) {
      return setError("Forecast days must be an integer between 1 and 16.");
    }
    if (!Number.isInteger(refreshIntervalMinutes) || refreshIntervalMinutes < 60 || refreshIntervalMinutes > 1440) {
      return setError("Refresh interval must be between 60 and 1440 minutes.");
    }
    if (!Number.isInteger(staleAfterMinutes) || staleAfterMinutes < 120 || staleAfterMinutes > 4320) {
      return setError("Stale after must be between 120 and 4320 minutes.");
    }
    if (staleAfterMinutes < refreshIntervalMinutes) {
      return setError("Stale after must be greater than or equal to refresh interval.");
    }
    if (!Number.isInteger(overnightStartHour) || overnightStartHour < 17 || overnightStartHour > 23) {
      return setError("Overnight start hour must be between 17 and 23.");
    }
    if (!Number.isInteger(overnightEndHour) || overnightEndHour < 4 || overnightEndHour > 11) {
      return setError("Overnight end hour must be between 4 and 11.");
    }
    if (!(criticalMinC <= highMinC && highMinC <= elevatedMinC)) {
      return setError("Cold thresholds must satisfy critical <= high <= elevated.");
    }

    setSaving(true);
    try {
      const patch: Partial<WeatherConfig> = {
        forecastDays,
        refreshIntervalMinutes,
        staleAfterMinutes,
        overnightStartHour,
        overnightEndHour,
        coldThresholds: {
          ...base.coldThresholds,
          criticalMinC,
          highMinC,
          elevatedMinC,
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
    ["refreshIntervalMinutes", "Refresh interval (60-1440 min)", 60, 1440, 15],
    ["staleAfterMinutes", "Stale after (120-4320 min)", 120, 4320, 15],
    ["overnightStartHour", "Overnight start (17-23 h)", 17, 23, 1],
    ["overnightEndHour", "Overnight end (4-11 h)", 4, 11, 1],
    ["criticalMinC", "Critical min (-30 to 30 °C)", -30, 30, 0.5],
    ["highMinC", "High min (-30 to 30 °C)", -30, 30, 0.5],
    ["elevatedMinC", "Elevated min (-30 to 30 °C)", -30, 30, 0.5],
  ];

  return (
    <article className="wx-root">
      <div className="between">
        <div>
          <h2>Admin weather coverage & health</h2>
          <small>Last successful update: {fmtClock(stats.lastRefreshAt)}</small>
        </div>
        <button
          type="button"
          className="primary"
          disabled={refreshing}
          onClick={onRefresh}
        >
          {refreshing ? "Updating..." : "Update forecasts"}
        </button>
      </div>

      {refreshResult && (
        <div className="notice">
          {formatRefreshSummary(refreshResult)}
        </div>
      )}

      <div>
        <span className="wx-section-label">Organization forecast coverage</span>
        <div className="wx-kpis">
          <div className="wx-kpi"><small>Total</small><strong>{stats.total}</strong></div>
          <div className="wx-kpi wx-kpi-ok"><small>Updated</small><strong>{stats.fresh}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>Outdated</small><strong>{stats.stale}</strong></div>
          <div className="wx-kpi"><small>Unavailable</small><strong>{stats.unavailable}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>Invalid</small><strong>{stats.invalid}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>Critical</small><strong>{stats.criticalCount}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>High</small><strong>{stats.highCount}</strong></div>
        </div>
      </div>

      {metrics && (
        <div>
          <span className="wx-section-label">Open-Meteo usage metrics</span>
          <small className="mt-4 mb-6">Current runtime session counters.</small>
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
                <th>Forecast status</th>
                <th>Status details</th>
                <th>Grid location</th>
                <th>Timezone</th>
                <th>Last updated</th>
                <th>Failed attempts</th>
              </tr>
            </thead>
            <tbody>
              {summary.shelters.map((v) => (
                <tr key={v.siteId}>
                  <td><b>{v.siteName}</b><small>{v.ward}</small></td>
                  <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                  <td>
                    <small>
                      {weatherStatusDescription(
                        v.weather.freshness,
                        v.weather.providerStatus,
                      )}
                      {v.weather.lastError ? ` ${v.weather.lastError}` : ""}
                    </small>
                  </td>
                  <td>{fmtCoord(v.weather.gridLocation)}</td>
                  <td>{v.weather.timezone || "--"}</td>
                  <td>{fmtClock(v.weather.lastSuccessAt)}</td>
                  <td>{v.weather.consecutiveFailures}</td>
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
          {fields.map(([key, label, min, max, step]) => {
            const inputId = `wx-cfg-${key}`;
            return (
              <label key={key} htmlFor={inputId}>
                {label}
                <input
                  id={inputId}
                  name={key}
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  required
                  value={draft[key]}
                  onChange={(e) => setField(key, e.target.value)}
                />
              </label>
            );
          })}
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
