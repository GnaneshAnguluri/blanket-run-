import React, { useCallback, useEffect, useState } from "react";
import type { Person } from "../../../packages/shared";
import type { OrgWeatherSummary, WeatherConfig, WeatherRefreshSummary } from "../../../packages/weather-types";
import { fetchWeather, refreshWeather } from "../../api";
import { AdminWeatherPanel } from "./AdminWeatherPanel";
import { CoordinatorWeatherView } from "./CoordinatorWeatherView";
import { ShelterWeatherPanel } from "./ShelterWeatherPanel";
import { AttributionFooter, FreshnessBadge, RiskBadge, fmtTemp } from "./WeatherBadge";
import { NO_FORECAST_MESSAGE } from "../ui/labels";
import "./weather.css";

export function WeatherPage({ person }: { person: Person }) {
  const [summary, setSummary] = useState<OrgWeatherSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<WeatherRefreshSummary | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);

  const isAdmin = person.role === "admin";
  const isCoordinator = person.role === "coordinator";
  const isStaff = person.role === "shelter_staff";
  const isManager = person.role === "point_manager";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchWeather();
      setSummary(res.summary);
    } catch (e: any) {
      setError(e?.message || "Could not load weather intelligence.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRefresh = useCallback(async () => {
    if (!isAdmin || refreshing) return;
    setRefreshing(true);
    setError("");
    try {
      const res = await refreshWeather(true);
      setRefreshResult(res.refresh);
      setSummary((await fetchWeather()).summary);
    } catch (e: any) {
      setError(e?.message || "Could not refresh weather forecasts.");
    } finally {
      setRefreshing(false);
    }
  }, [isAdmin, refreshing]);

  const handleConfigSaved = useCallback(async (cfg: WeatherConfig) => {
    setSummary((prev) => (prev ? { ...prev, config: cfg } : prev));
    await load();
  }, [load]);

  const selectedView = summary?.shelters.find((v) => v.siteId === selectedSiteId) ?? null;

  return (
    <div className="wx-root">
      {loading && !summary && <article><p>Loading shelter weather intelligence...</p></article>}
      {error && (
        <article className="warning" role="alert">
          <div className="between">
            <span>{error}</span>
            <button type="button" className="sm" onClick={load}>Retry</button>
          </div>
        </article>
      )}
      {summary && isAdmin && (
        <AdminWeatherPanel
          summary={summary}
          refreshing={refreshing}
          refreshResult={refreshResult}
          onRefresh={handleRefresh}
          onConfigSaved={handleConfigSaved}
        />
      )}
      {summary && (isAdmin || isCoordinator) && (
        <>
          <CoordinatorWeatherView
            summary={summary}
            selectedSiteId={selectedSiteId}
            onSelectSite={setSelectedSiteId}
            isAdmin={isAdmin}
            onRefresh={isAdmin ? handleRefresh : undefined}
            refreshing={refreshing}
          />
          {selectedView && (
            <ShelterWeatherPanel
              view={selectedView}
              onClose={() => setSelectedSiteId(null)}
              isAdmin={isAdmin}
              onRefresh={isAdmin ? handleRefresh : undefined}
              refreshing={refreshing}
            />
          )}
        </>
      )}
      {summary && isStaff && (
        summary.shelters.length === 0
          ? <article><p>No assigned shelters found for your account.</p></article>
          : summary.shelters.map((view) => <ShelterWeatherPanel key={view.siteId} view={view} />)
      )}
      {summary && isManager && (
        <article className="wx-root">
          <h2>Operational cold-risk & Blanket needs</h2>
          {summary.shelters.length > 0 &&
            summary.shelters.every(
              (v) =>
                v.weather.freshness === "unavailable" &&
                !v.weather.lastSuccessAt,
            ) && <div className="warning">{NO_FORECAST_MESSAGE}</div>}
          <div className="wx-cards">
            {summary.shelters.map((v) => (
              <div className="wx-block" key={v.siteId}>
                <div className="between"><b>{v.siteName}</b><RiskBadge level={v.risk.level} /></div>
                <div className="row mt-8">
                  <FreshnessBadge freshness={v.weather.freshness} />
                  <small>Overnight min: {fmtTemp(v.risk.lowestTempC)}</small>
                </div>
                <div className="wx-metrics-mini">
                  <div><small>Blanket shortage</small><b>{v.recommendation.currentShortage}</b></div>
                  <div><small>Forecast extra</small><b>{v.recommendation.suggestedAdditional}</b></div>
                </div>
              </div>
            ))}
            {summary.shelters.length === 0 && <p>No active shelters in scope.</p>}
          </div>
        </article>
      )}
      <AttributionFooter text={summary?.attribution.text} url={summary?.attribution.url} />
    </div>
  );
}
