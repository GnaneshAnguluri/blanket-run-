import React, { useCallback, useEffect, useRef, useState } from "react";
import type { Person } from "../../../packages/shared";
import type { OrgWeatherSummary, WeatherConfig, WeatherRefreshSummary } from "../../../packages/weather-types";
import { fetchWeather, refreshWeather } from "../../api";
import { useI18n } from "../../i18n/context";
import { AdminWeatherPanel } from "./AdminWeatherPanel";
import { CoordinatorWeatherView } from "./CoordinatorWeatherView";
import { ShelterWeatherPanel } from "./ShelterWeatherPanel";
import { AttributionFooter, FreshnessBadge, RiskBadge, fmtTemp } from "./WeatherBadge";
import { NO_FORECAST_MESSAGE } from "../ui/labels";
import { useWeatherContext } from "./weatherContext";
import "./weather.css";

export function WeatherPage({ person }: { person: Person }) {
  const { t } = useI18n();
  const { notifyUpdated } = useWeatherContext();
  const [summary, setSummary] = useState<OrgWeatherSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshResult, setRefreshResult] = useState<WeatherRefreshSummary | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const isAdmin = person.role === "admin";
  const isCoordinator = person.role === "coordinator";
  const isStaff = person.role === "shelter_staff";
  const isManager = person.role === "point_manager";

  const load = useCallback(async () => {
    const id = ++reqIdRef.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetchWeather();
      if (mountedRef.current && id === reqIdRef.current) {
        setSummary(res.summary);
        notifyUpdated(res.summary);
      }
    } catch (e: any) {
      if (mountedRef.current && id === reqIdRef.current) {
        setError(e?.message || "Could not load weather intelligence.");
      }
    } finally {
      if (mountedRef.current && id === reqIdRef.current) setLoading(false);
    }
  }, [notifyUpdated]);

  useEffect(() => { void load(); }, [load]);

  const handleRefresh = useCallback(async () => {
    if (!isAdmin || refreshing) return;
    const id = ++reqIdRef.current;
    setRefreshing(true);
    setError("");
    try {
      const res = await refreshWeather(true);
      if (!mountedRef.current || id !== reqIdRef.current) return;
      setRefreshResult(res.refresh);
      const next = await fetchWeather();
      if (mountedRef.current && id === reqIdRef.current) {
        setSummary(next.summary);
        notifyUpdated(next.summary);
      }
    } catch (e: any) {
      if (mountedRef.current && id === reqIdRef.current) {
        setError(e?.message || "Could not refresh weather forecasts.");
      }
    } finally {
      if (mountedRef.current && id === reqIdRef.current) setRefreshing(false);
    }
  }, [isAdmin, refreshing, notifyUpdated]);

  const handleConfigSaved = useCallback(async (cfg: WeatherConfig) => {
    setSummary((prev) => (prev ? { ...prev, config: cfg } : prev));
    await load();
  }, [load]);

  const selectedView = summary?.shelters.find((v) => v.siteId === selectedSiteId) ?? null;

  return (
    <div className="wx-root">
      {loading && !summary && (
        <article><p>{t("Loading shelter weather intelligence...", "आश्रय स्थल मौसम जानकारी लोड हो रही है...")}</p></article>
      )}
      {error && (
        <article className="warning" role="alert">
          <div className="between">
            <span>{error}</span>
            <button type="button" className="sm" onClick={load}>{t("Retry", "पुनः प्रयास करें")}</button>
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
          ? <article><p>{t("No assigned shelters found for your account.", "आपके खाते से जुड़ा कोई आश्रय स्थल नहीं मिला।")}</p></article>
          : summary.shelters.map((view) => <ShelterWeatherPanel key={view.siteId} view={view} />)
      )}
      {summary && isManager && (
        <article className="wx-root">
          <h2>{t("Operational cold-risk & Blanket needs", "संचालन शीत-जोखिम और कंबल आवश्यकता")}</h2>
          {summary.shelters.length > 0 &&
            summary.shelters.every(
              (v) =>
                v.weather.freshness === "unavailable" &&
                !v.weather.lastSuccessAt,
            ) && (
              <div className="warning">
                {t(NO_FORECAST_MESSAGE, "मौसम जानकारी अभी उपलब्ध नहीं है। प्रशासक पूर्वानुमान अद्यतन शुरू कर सकते हैं।")}
              </div>
            )}
          <div className="wx-cards">
            {summary.shelters.map((v) => (
              <div className="wx-block" key={v.siteId}>
                <div className="between"><b>{v.siteName}</b><RiskBadge level={v.risk.level} /></div>
                <div className="row mt-8">
                  <FreshnessBadge freshness={v.weather.freshness} />
                  <small>{t("Overnight min", "रात का न्यूनतम")}: {fmtTemp(v.risk.lowestTempC)}</small>
                </div>
                <div className="wx-metrics-mini">
                  <div><small>{t("Blanket shortage", "कंबल की कमी")}</small><b>{v.recommendation.currentShortage}</b></div>
                  <div><small>{t("Forecast extra", "पूर्वानुमान अतिरिक्त")}</small><b>{v.recommendation.suggestedAdditional}</b></div>
                </div>
              </div>
            ))}
            {summary.shelters.length === 0 && <p>{t("No active shelters in scope.", "कार्यक्षेत्र में कोई सक्रिय आश्रय स्थल नहीं।")}</p>}
          </div>
        </article>
      )}
      <AttributionFooter text={summary?.attribution.text} url={summary?.attribution.url} />
    </div>
  );
}
