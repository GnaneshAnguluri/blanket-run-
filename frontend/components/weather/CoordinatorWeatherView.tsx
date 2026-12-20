import React, { useMemo, useState } from "react";
import type { OrgWeatherSummary } from "../../../packages/weather-types";
import { FreshnessBadge, RiskBadge, fmtClock, fmtDateShort, fmtTemp, fmtWind, riskSeverity } from "./WeatherBadge";
import { DailyTempChart } from "./DailyTempChart";

type TrendRow = {
  date: string;
  minTemp: number | null;
  maxWind: number | null;
  maxPrecip: number | null;
  shelters: number;
};

export function CoordinatorWeatherView({
  summary,
  onSelectSite,
  selectedSiteId,
  isAdmin,
  onRefresh,
  refreshing,
}: {
  summary: OrgWeatherSummary;
  onSelectSite: (siteId: string) => void;
  selectedSiteId?: string | null;
  isAdmin?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const sorted = useMemo(
    () =>
      [...summary.shelters].sort((a, b) => {
        const riskDiff = riskSeverity(b.risk.level) - riskSeverity(a.risk.level);
        if (riskDiff !== 0) return riskDiff;
        const aNeed = a.recommendation.currentShortage + a.recommendation.suggestedAdditional;
        const bNeed = b.recommendation.currentShortage + b.recommendation.suggestedAdditional;
        if (bNeed !== aNeed) return bNeed - aNeed;
        return (a.risk.lowestTempC ?? 999) - (b.risk.lowestTempC ?? 999);
      }),
    [summary.shelters],
  );

  const orgUsableBlankets = summary.shelters[0]?.recommendation.currentUsableStock ?? 0;
  const totalShortage = summary.shelters.reduce((n, v) => n + v.recommendation.currentShortage, 0);
  const totalExtra = summary.shelters.reduce((n, v) => n + v.recommendation.suggestedAdditional, 0);
  const hasAnyForecast = summary.shelters.some((v) => !!v.weather.forecast);
  const dataQualityIssues = summary.shelters.filter(
    (v) =>
      v.weather.freshness !== "fresh" ||
      v.weather.providerStatus === "missing_coords",
  );
  const alerts = summary.alerts ?? [];

  const priorities = sorted.filter(
    (v) =>
      v.risk.level === "Critical" ||
      v.risk.level === "High" ||
      v.recommendation.currentShortage > 0 ||
      v.recommendation.suggestedAdditional > 0,
  );

  const dailyTrend = useMemo(() => {
    const map = new Map<string, TrendRow>();
    for (const v of summary.shelters) {
      for (const d of v.weather.forecast?.daily ?? []) {
        const row = map.get(d.date) ?? { date: d.date, minTemp: null, maxWind: null, maxPrecip: null, shelters: 0 };
        row.shelters += 1;
        if (d.tempMinC != null) row.minTemp = row.minTemp === null ? d.tempMinC : Math.min(row.minTemp, d.tempMinC);
        if (d.windSpeedMaxKmh != null) {
          row.maxWind = row.maxWind === null ? d.windSpeedMaxKmh : Math.max(row.maxWind, d.windSpeedMaxKmh);
        }
        if (d.precipitationProbMaxPct != null) {
          row.maxPrecip = row.maxPrecip === null
            ? d.precipitationProbMaxPct
            : Math.max(row.maxPrecip, d.precipitationProbMaxPct);
        }
        map.set(d.date, row);
      }
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  }, [summary.shelters]);

  return (
    <article className="wx-root">
      <div className="between">
        <h2>Coordinator cold-risk &amp; Blanket plan <span className="count-pill">{sorted.length} {sorted.length === 1 ? "shelter" : "shelters"}</span></h2>
        {isAdmin && onRefresh && (
          <button type="button" className="sm" disabled={refreshing} onClick={onRefresh}>
            {refreshing ? "Refreshing..." : "Refresh forecasts"}
          </button>
        )}
      </div>

      {!hasAnyForecast && (
        <div className="warning">
          <div className="between">
            <span><b>No forecast fetched yet.</b> Run a refresh to pull live shelter forecasts from Open-Meteo.</span>
            {isAdmin && onRefresh && (
              <button type="button" className="primary sm" disabled={refreshing} onClick={onRefresh}>
                {refreshing ? "Refreshing..." : "Refresh now"}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="wx-kpis">
        <div className="wx-kpi wx-kpi-ok"><small>Org-wide hub Blankets</small><strong>{orgUsableBlankets}</strong></div>
        <div className={`wx-kpi ${totalShortage > 0 ? "wx-kpi-crit" : ""}`}>
          <small>Current Blanket shortage</small><strong>{totalShortage}</strong>
        </div>
        <div className={`wx-kpi ${totalExtra > 0 ? "wx-kpi-warn" : ""}`}>
          <small>Forecast extra Blankets</small><strong>{totalExtra}</strong>
        </div>
        <div className={`wx-kpi ${summary.stats.criticalCount > 0 ? "wx-kpi-crit" : ""}`}>
          <small>Critical / High shelters</small>
          <strong>{summary.stats.criticalCount} / {summary.stats.highCount}</strong>
        </div>
      </div>

      {alerts.length > 0 && (
        <div>
          <span className="wx-section-label">Active weather alerts ({alerts.length})</span>
          <div className="wx-cards mt-8">
            {alerts.slice(0, 6).map((a) => (
              <div className="wx-block" key={a.dedupKey}>
                <div className="between">
                  <b>{a.title}</b>
                  <span className={`wx-badge wx-risk-${a.severity === "critical" ? "critical" : a.severity === "warning" ? "elevated" : "normal"}`}>
                    {a.severity}
                  </span>
                </div>
                <small>{a.detail}</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {dataQualityIssues.length > 0 && (
        <div>
          <span className="wx-section-label">Forecast unavailable / data quality queue ({dataQualityIssues.length})</span>
          <div className="wx-table-wrap mt-8">
            <table>
              <thead>
                <tr>
                  <th>Shelter</th>
                  <th>Freshness</th>
                  <th>Provider status</th>
                  <th>Last success</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {dataQualityIssues.map((v) => (
                  <tr key={`dq-${v.siteId}`}>
                    <td><b>{v.siteName}</b><small>{v.ward}</small></td>
                    <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                    <td><small>{v.weather.providerStatus.replace(/_/g, " ")}</small></td>
                    <td><small>{fmtClock(v.weather.lastSuccessAt)}</small></td>
                    <td>
                      <small>
                        {v.weather.providerStatus === "missing_coords"
                          ? "Missing coordinates — update site location"
                          : v.weather.lastError || "No fresh forecast saved; do not treat as Normal"}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <span className="wx-section-label">Calculated cold-risk level by shelter (sorted by severity)</span>
        {sorted.length === 0 ? (
          <p>No active shelters available in your organization scope.</p>
        ) : (
          <div className="wx-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Shelter</th>
                  <th>Risk</th>
                  <th>Freshness</th>
                  <th>Overnight</th>
                  <th>Hrs</th>
                  <th>Shortage</th>
                  <th>Extra</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((v) => {
                  const open = expandedId === v.siteId;
                  const minT = v.weather.forecast?.coldestOvernight?.minTempC ?? v.risk.lowestTempC;
                  return (
                    <React.Fragment key={v.siteId}>
                      <tr className={selectedSiteId === v.siteId ? "wx-row-selected" : ""}>
                        <td><b>{v.siteName}</b><small>{v.ward}</small></td>
                        <td><RiskBadge level={v.risk.level} /></td>
                        <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                        <td>{fmtTemp(minT)}</td>
                        <td>{v.risk.coldExposureHours} h</td>
                        <td>{v.recommendation.currentShortage}</td>
                        <td>{v.recommendation.suggestedAdditional}</td>
                        <td>
                          <div className="row" style={{ flexWrap: "nowrap" }}>
                            <button type="button" className="sm" onClick={() => onSelectSite(v.siteId)}>Inspect</button>
                            <button type="button" className="sm ghost" onClick={() => setExpandedId(open ? null : v.siteId)}>
                              {open ? "Hide" : "Why"}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={8}>
                            <ul className="wx-list">
                              {v.risk.factors.map((f, i) => <li key={`f-${i}`}>{f}</li>)}
                              {v.recommendation.reasons.map((r, i) => <li key={`r-${i}`}>{r}</li>)}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <span className="wx-section-label">Distribution priority recommendations (Blankets)</span>
        {priorities.length === 0 ? (
          <p>No urgent Blanket shortfalls or elevated cold-risk alerts right now.</p>
        ) : (
          <div className="wx-cards">
            {priorities.map((v) => (
              <div className="wx-block" key={`p-${v.siteId}`}>
                <div className="between"><b>{v.siteName}</b><RiskBadge level={v.risk.level} /></div>
                <small>
                  Shortage: {v.recommendation.currentShortage} | Forecast extra: {v.recommendation.suggestedAdditional} | Overnight min: {fmtTemp(v.risk.lowestTempC)}
                </small>
                {v.recommendation.reasons[0] && <p className="mt-8">{v.recommendation.reasons[0]}</p>}
                <div className="row mt-8">
                  <button type="button" className="sm" onClick={() => onSelectSite(v.siteId)}>Open forecast</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <span className="wx-section-label">Daily forecast (7-day org trend)</span>
        {dailyTrend.length === 0 ? <p>No daily forecast trend available yet.</p> : (
          <>
            <div className="mt-8 mb-12">
              <DailyTempChart
                rows={dailyTrend.map((d) => ({
                  date: d.date,
                  minTempC: d.minTemp,
                }))}
              />
            </div>
            <div className="wx-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Coldest min temp</th>
                  <th>Peak wind</th>
                  <th>Max precip prob</th>
                  <th>Shelters reporting</th>
                </tr>
              </thead>
              <tbody>
                {dailyTrend.map((d) => (
                  <tr key={d.date}>
                    <td>{fmtDateShort(d.date)}</td>
                    <td>{fmtTemp(d.minTemp)}</td>
                    <td>{fmtWind(d.maxWind)}</td>
                    <td>{d.maxPrecip != null ? `${Math.round(d.maxPrecip)}%` : "--"}</td>
                    <td>{d.shelters}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
    </article>
  );
}
