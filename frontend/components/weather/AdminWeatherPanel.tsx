import React, { useEffect, useState } from "react";
import {
  DEFAULT_WEATHER_CONFIG,
  type OrgWeatherSummary,
  type WeatherConfig,
  type WeatherRefreshSummary,
} from "../../../packages/weather-types";
import { updateWeatherConfig } from "../../api";
import { useI18n } from "../../i18n/context";
import { FreshnessBadge, fmtCoord } from "./WeatherBadge";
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
  warmthGateC: string;
  warmthMinScoreC: string;
  exposureBelowC: string;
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
  warmthGateC: String(c.coldThresholds.warmthGateC),
  warmthMinScoreC: String(c.coldThresholds.warmthMinScoreC),
  exposureBelowC: String(c.coldThresholds.exposureBelowC),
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
  const { t, hi, lang, formatLocaleDate } = useI18n();
  const fmtClockL = (ts: number | string | null | undefined) =>
    ts == null || ts === "" ? "--" : formatLocaleDate(ts, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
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

  const formatRefreshL = (r: WeatherRefreshSummary) => formatRefreshSummary(r, lang);
  const statusDesc = (freshness: OrgWeatherSummary["shelters"][number]["weather"]["freshness"], providerStatus?: string) =>
    weatherStatusDescription(freshness, providerStatus, lang);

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
    const warmthGateC = Number(draft.warmthGateC);
    const warmthMinScoreC = Number(draft.warmthMinScoreC);
    const exposureBelowC = Number(draft.exposureBelowC);

    if (!Number.isInteger(forecastDays) || forecastDays < 1 || forecastDays > 16) {
      return setError(t("Forecast days must be an integer between 1 and 16.", "पूर्वानुमान दिन 1 से 16 के बीच पूर्णांक होना चाहिए।"));
    }
    if (!Number.isInteger(refreshIntervalMinutes) || refreshIntervalMinutes < 60 || refreshIntervalMinutes > 1440) {
      return setError(t("Refresh interval must be between 60 and 1440 minutes.", "ताज़ा करने का अंतराल 60 से 1440 मिनट के बीच होना चाहिए।"));
    }
    if (!Number.isInteger(staleAfterMinutes) || staleAfterMinutes < 120 || staleAfterMinutes > 4320) {
      return setError(t("Stale after must be between 120 and 4320 minutes.", "पुराना मानने की अवधि 120 से 4320 मिनट के बीच होनी चाहिए।"));
    }
    if (staleAfterMinutes < refreshIntervalMinutes) {
      return setError(t("Stale after must be greater than or equal to refresh interval.", "पुराना मानने की अवधि ताज़ा अंतराल के बराबर या अधिक होनी चाहिए।"));
    }
    if (!Number.isInteger(overnightStartHour) || overnightStartHour < 17 || overnightStartHour > 23) {
      return setError(t("Overnight start hour must be between 17 and 23.", "रात्रि प्रारंभ घंटा 17 से 23 के बीच होना चाहिए।"));
    }
    if (!Number.isInteger(overnightEndHour) || overnightEndHour < 4 || overnightEndHour > 11) {
      return setError(t("Overnight end hour must be between 4 and 11.", "रात्रि समाप्ति घंटा 4 से 11 के बीच होना चाहिए।"));
    }
    if (!(criticalMinC <= highMinC && highMinC <= elevatedMinC)) {
      return setError(t("Cold thresholds must satisfy critical <= high <= elevated.", "शीत सीमाएँ गंभीर <= उच्च <= बढ़ा हुआ होनी चाहिए।"));
    }
    if ([warmthGateC, warmthMinScoreC, exposureBelowC].some((v) => !Number.isFinite(v) || v < -30 || v > 30)) {
      return setError(t("Thermal thresholds must be between -30 and 30 °C.", "तापीय सीमाएँ -30 से 30 °C के बीच होनी चाहिए।"));
    }
    if (!(warmthGateC <= warmthMinScoreC)) {
      return setError(t("Warmth gate must be <= warmth score threshold.", "गर्माहट गेट सीमा <= गर्माहट स्कोर सीमा होनी चाहिए।"));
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
          warmthGateC,
          warmthMinScoreC,
          exposureBelowC,
        },
      };
      const res = await updateWeatherConfig(patch);
      onConfigSaved(res.config);
      setNotice(t("Weather configuration saved.", "मौसम सेटिंग्स सहेजी गईं।"));
    } catch (err: any) {
      setError(err?.message || t("Could not update weather configuration.", "मौसम सेटिंग्स अद्यतन नहीं हो सकीं।"));
    } finally {
      setSaving(false);
    }
  }

  const { stats, metrics } = summary;
  const fields: Array<[keyof Draft, string, number, number, number]> = [
    ["forecastDays", t("Forecast days (1-16)", "पूर्वानुमान दिन (1-16)"), 1, 16, 1],
    ["refreshIntervalMinutes", t("Refresh interval (60-1440 min)", "अद्यतन अंतराल (60-1440 मिनट)"), 60, 1440, 15],
    ["staleAfterMinutes", t("Stale after (120-4320 min)", "पुराना मानें (120-4320 मिनट)"), 120, 4320, 15],
    ["overnightStartHour", t("Overnight start (17-23 h)", "रात्रि प्रारंभ (17-23 बजे)"), 17, 23, 1],
    ["overnightEndHour", t("Overnight end (4-11 h)", "रात्रि समाप्ति (4-11 बजे)"), 4, 11, 1],
    ["criticalMinC", t("Critical min (-30 to 30 °C)", "गंभीर न्यूनतम (-30 से 30 °C)"), -30, 30, 0.5],
    ["highMinC", t("High min (-30 to 30 °C)", "उच्च न्यूनतम (-30 से 30 °C)"), -30, 30, 0.5],
    ["elevatedMinC", t("Elevated min (-30 to 30 °C)", "बढ़ा न्यूनतम (-30 से 30 °C)"), -30, 30, 0.5],
    ["warmthGateC", t("Warmth gate (-30 to 30 °C)", "गर्माहट गेट (-30 से 30 °C)"), -30, 30, 0.5],
    ["warmthMinScoreC", t("Warmth score boost (-30 to 30 °C)", "गर्माहट स्कोर सीमा (-30 से 30 °C)"), -30, 30, 0.5],
    ["exposureBelowC", t("Exposure hours below (-30 to 30 °C)", "संपर्क घंटे सीमा (-30 से 30 °C)"), -30, 30, 0.5],
  ];

  return (
    <article className="wx-root">
      <div className="between">
        <div>
          <h2>{t("Admin weather coverage & health", "प्रशासक मौसम कवरेज और स्थिति")}</h2>
          <small>{t("Last successful update", "अंतिम सफल अद्यतन")}: {fmtClockL(stats.lastRefreshAt)}</small>
        </div>
        <button type="button" className="primary" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? t("Updating...", "अद्यतन जारी...") : t("Update forecasts", "पूर्वानुमान अद्यतन करें")}
        </button>
      </div>

      {refreshResult && <div className="notice">{formatRefreshL(refreshResult)}</div>}

      <div>
        <span className="wx-section-label">{t("Organization forecast coverage", "संगठन पूर्वानुमान कवरेज")}</span>
        <div className="wx-kpis">
          <div className="wx-kpi"><small>{t("Total", "कुल")}</small><strong>{stats.total}</strong></div>
          <div className="wx-kpi wx-kpi-ok"><small>{t("Updated", "अद्यतन")}</small><strong>{stats.fresh}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>{t("Outdated", "पुराना")}</small><strong>{stats.stale}</strong></div>
          <div className="wx-kpi"><small>{t("Unavailable", "अनुपलब्ध")}</small><strong>{stats.unavailable}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>{t("Invalid", "अमान्य")}</small><strong>{stats.invalid}</strong></div>
          <div className="wx-kpi wx-kpi-crit"><small>{t("Critical", "गंभीर")}</small><strong>{stats.criticalCount}</strong></div>
          <div className="wx-kpi wx-kpi-warn"><small>{t("High", "उच्च")}</small><strong>{stats.highCount}</strong></div>
        </div>
      </div>

      {metrics && (
        <div>
          <span className="wx-section-label">{t("Open-Meteo usage metrics", "Open-Meteo उपयोग आंकड़े")}</span>
          <small className="mt-4 mb-6">{t("Current runtime session counters.", "वर्तमान सत्र के आंकड़े।")}</small>
          <div className="wx-kpis">
            <div className="wx-kpi"><small>{t("Fetch count", "प्राप्ति संख्या")}</small><strong>{metrics.fetchCount}</strong></div>
            <div className="wx-kpi wx-kpi-ok"><small>{t("Cache hits", "कैश हिट")}</small><strong>{metrics.cacheHits}</strong></div>
            <div className="wx-kpi"><small>{t("Dedup saved", "बचे दोहरे अनुरोध")}</small><strong>{metrics.dedupSaved}</strong></div>
            <div className={`wx-kpi ${metrics.errors > 0 ? "wx-kpi-crit" : ""}`}><small>{t("Errors", "त्रुटियाँ")}</small><strong>{metrics.errors}</strong></div>
            <div className="wx-kpi"><small>{t("Last latency", "अंतिम विलंबता")}</small><strong>{metrics.lastLatencyMs != null ? `${Math.round(metrics.lastLatencyMs)} ms` : "--"}</strong></div>
          </div>
        </div>
      )}

      <div>
        <span className="wx-section-label">{t("Per-shelter feed health", "प्रत्येक आश्रय स्थल की फ़ीड स्थिति")}</span>
        <div className="wx-table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("Shelter", "आश्रय स्थल")}</th>
                <th>{t("Forecast status", "पूर्वानुमान स्थिति")}</th>
                <th>{t("Status details", "स्थिति विवरण")}</th>
                <th>{t("Grid location", "ग्रिड स्थान")}</th>
                <th>{t("Timezone", "समय क्षेत्र")}</th>
                <th>{t("Last updated", "अंतिम अद्यतन")}</th>
                <th>{t("Failed attempts", "विफल प्रयास")}</th>
              </tr>
            </thead>
            <tbody>
              {summary.shelters.map((v) => (
                <tr key={v.siteId}>
                  <td><b>{v.siteName}</b><small>{v.ward}</small></td>
                  <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                  <td><small>{statusDesc(v.weather.freshness, v.weather.providerStatus)}{v.weather.lastError ? ` ${v.weather.lastError}` : ""}</small></td>
                  <td>{fmtCoord(v.weather.gridLocation)}</td>
                  <td>{v.weather.timezone || "--"}</td>
                  <td>{fmtClockL(v.weather.lastSuccessAt)}</td>
                  <td>{v.weather.consecutiveFailures}</td>
                </tr>
              ))}
              {summary.shelters.length === 0 && (
                <tr><td colSpan={7}>{t("No active shelters configured.", "कोई सक्रिय आश्रय स्थल कॉन्फ़िगर नहीं है।")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form className="wx-block" onSubmit={saveConfig}>
        <span className="wx-section-label">{t("Weather & cold-risk thresholds", "मौसम और शीत-जोखिम सीमाएँ")}</span>
        {notice && <div className="notice">{notice}</div>}
        {error && <div className="warning">{error}</div>}
        <div className="wx-config-grid">
          {fields.map(([key, label, min, max, step]) => {
            const inputId = `wx-cfg-${key}`;
            return (
              <label key={key} htmlFor={inputId}>
                {label}
                <input id={inputId} name={key} type="number" min={min} max={max} step={step} required value={draft[key]} onChange={(e) => setField(key, e.target.value)} />
              </label>
            );
          })}
        </div>
        <div className="row">
          <button type="submit" className="primary" disabled={saving}>
            {saving ? t("Saving...", "सहेजा जा रहा है...") : t("Save config", "सेटिंग्स सहेजें")}
          </button>
        </div>
      </form>
    </article>
  );
}
