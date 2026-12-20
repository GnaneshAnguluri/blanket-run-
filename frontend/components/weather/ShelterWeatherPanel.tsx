import React from "react";
import type { ShelterWeatherView } from "../../../packages/weather-types";
import {
  FreshnessBadge, RiskBadge, fmtClock, fmtCoord, fmtDateShort, fmtTemp, fmtWind, wmoLabel,
} from "./WeatherBadge";
import { DailyTempChart } from "./DailyTempChart";

export function ShelterWeatherPanel({
  view,
  onClose,
  isAdmin,
  onRefresh,
  refreshing,
}: {
  view: ShelterWeatherView;
  onClose?: () => void;
  isAdmin?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const { weather, risk, recommendation: rec } = view;
  const fc = weather.forecast;
  const cur = fc?.current ?? null;
  const night = fc?.coldestOvernight ?? null;
  const elev = weather.elevationM ?? fc?.elevationM;
  const gridShift =
    weather.requestedLocation &&
    weather.gridLocation &&
    (Math.abs(weather.requestedLocation.lat - weather.gridLocation.lat) > 0.001 ||
      Math.abs(weather.requestedLocation.lng - weather.gridLocation.lng) > 0.001);

  const emptyMessage =
    weather.providerStatus === "missing_coords"
      ? "No coordinates configured for this shelter; cannot fetch a forecast."
      : weather.freshness === "invalid"
        ? "Last weather response failed validation and was quarantined."
        : "No forecast fetched yet for this shelter.";

  const blanketStats: Array<[string, number]> = [
    ["Approved demand", rec.approvedDemand],
    ["Delivered stock", rec.deliveredStock],
    ["Incoming stock", rec.incomingStock],
    ["Current shortage", rec.currentShortage],
    ["Forecast extra", rec.forecastAdditionalDemand],
    ["Suggested addl.", rec.suggestedAdditional],
  ];

  return (
    <article className="wx-root">
      <div className="between">
        <div>
          <h2>{view.siteName} <span>{view.ward}</span></h2>
          <small>Shelter status: {view.status}</small>
        </div>
        <div className="row">
          <RiskBadge level={risk.level} />
          <FreshnessBadge freshness={weather.freshness} />
          {onClose && <button type="button" className="sm" onClick={onClose}>Close</button>}
        </div>
      </div>

      {!fc && (
        <div className="warning">
          <div className="between">
            <span>
              <b>{emptyMessage}</b>
              {weather.lastError && <small>{weather.lastError}</small>}
            </span>
            {isAdmin && onRefresh && weather.providerStatus !== "missing_coords" && (
              <button type="button" className="primary sm" disabled={refreshing} onClick={onRefresh}>
                {refreshing ? "Refreshing..." : "Refresh now"}
              </button>
            )}
          </div>
        </div>
      )}

      {fc && weather.freshness === "stale" && (
        <div className="warning">
          Stale forecast: showing last saved observation from{" "}
          {fmtClock(weather.lastSuccessAt ?? fc.fetchedAt)}.
        </div>
      )}

      <div className="wx-grid-2">
        <div className="wx-block">
          <span className="wx-section-label">Current conditions (Open-Meteo)</span>
          {cur ? (
            <>
              <div className="between">
                <span className="wx-temp-main">{fmtTemp(cur.temperatureC)}</span>
                <small>{wmoLabel(cur.weatherCode)}</small>
              </div>
              <div className="wx-metrics-mini">
                <div><small>Feels like</small><b>{fmtTemp(cur.apparentTemperatureC)}</b></div>
                <div><small>Wind</small><b>{fmtWind(cur.windSpeedKmh)}</b></div>
                <div>
                  <small>Humidity</small>
                  <b>{cur.relativeHumidityPct != null ? `${Math.round(cur.relativeHumidityPct)}%` : "--"}</b>
                </div>
              </div>
              <small className="mt-8">Last updated: {fmtClock(cur.time)}</small>
            </>
          ) : <p>Current conditions unavailable.</p>}
        </div>

        <div className="wx-block">
          <span className="wx-section-label">Overnight forecast</span>
          {night ? (
            <>
              <div className="between">
                <span className="wx-temp-main">{fmtTemp(night.minTempC)}</span>
                <small>{fmtDateShort(night.nightDate)}</small>
              </div>
              <div className="wx-metrics-mini">
                <div><small>Feels min</small><b>{fmtTemp(night.minApparentC)}</b></div>
                <div><small>Exposure hrs</small><b>{night.hoursBelowThreshold} h</b></div>
                <div><small>Max wind</small><b>{fmtWind(night.maxWindKmh)}</b></div>
              </div>
              <small className="mt-8">Window: {fmtClock(night.startTime)} to {fmtClock(night.endTime)}</small>
            </>
          ) : <p>Overnight forecast window unavailable.</p>}
        </div>
      </div>

      <div className="wx-grid-2">
        <div className="wx-block">
          <span className="wx-section-label">Calculated cold-risk level</span>
          <div className="row">
            <RiskBadge level={risk.level} />
            <b>Score: {Math.round(risk.score)} / 100</b>
            <small>Confidence: {risk.confidence}</small>
            <small>Data: {risk.dataQuality}</small>
          </div>
          {risk.factors.length > 0 ? (
            <ul className="wx-list">{risk.factors.map((f, i) => <li key={i}>{f}</li>)}</ul>
          ) : <p className="mt-8">No contributing cold-risk factors recorded.</p>}
          <p className="wx-disclaimer">{risk.disclaimer}</p>
        </div>

        <div className="wx-block">
          <span className="wx-section-label">Suggested blanket requirement</span>
          <small>
            Occupancy: {rec.occupancy != null ? `${rec.occupancy} (configured)` : "Not set (not assumed as 0)"}
          </small>
          <div className="wx-metrics-mini">
            {blanketStats.map(([label, val]) => (
              <div key={label}><small>{label}</small><b>{val} Blankets</b></div>
            ))}
          </div>
          {rec.reasons.length > 0 && (
            <ul className="wx-list">{rec.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          )}
        </div>
      </div>

      <div>
        <span className="wx-section-label">Daily forecast (7-day outlook)</span>
        {fc && fc.daily.length > 0 ? (
          <>
            <div className="mt-8 mb-12">
              <DailyTempChart
                rows={fc.daily.map((d) => ({
                  date: d.date,
                  minTempC: d.tempMinC,
                  maxTempC: d.tempMaxC,
                }))}
              />
            </div>
            <div className="wx-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Condition</th>
                  <th>Min / Max</th>
                  <th>Feels min</th>
                  <th>Wind / Gusts</th>
                  <th>Precip prob</th>
                </tr>
              </thead>
              <tbody>
                {fc.daily.map((d) => (
                  <tr key={d.date}>
                    <td>{fmtDateShort(d.date)}</td>
                    <td>{wmoLabel(d.weatherCode)}</td>
                    <td>{fmtTemp(d.tempMinC)} / {fmtTemp(d.tempMaxC)}</td>
                    <td>{fmtTemp(d.apparentMinC)}</td>
                    <td>{fmtWind(d.windSpeedMaxKmh)} / {fmtWind(d.windGustsMaxKmh)}</td>
                    <td>{d.precipitationProbMaxPct != null ? `${Math.round(d.precipitationProbMaxPct)}%` : "--"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ) : <p>Daily forecast unavailable.</p>}
      </div>

      <div className="wx-meta">
        <span>Requested coords: {fmtCoord(weather.requestedLocation)}</span>
        <span>Grid coords: {fmtCoord(weather.gridLocation ?? fc?.gridLocation)}</span>
        {gridShift && <span>(Grid snapped to nearest Open-Meteo cell)</span>}
        <span>Elevation: {elev != null ? `${Math.round(elev)} m` : "--"}</span>
        <span>Timezone: {weather.timezone || fc?.timezone || "--"}</span>
        <span>Last success: {fmtClock(weather.lastSuccessAt)}</span>
        {weather.consecutiveFailures > 0 && (
          <span className="text-danger">Failures: {weather.consecutiveFailures}</span>
        )}
        {weather.lastError && <span className="text-danger">Last error: {weather.lastError}</span>}
      </div>
    </article>
  );
}
