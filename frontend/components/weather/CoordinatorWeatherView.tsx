import React, { useMemo, useState } from "react";
import type { OrgWeatherSummary } from "../../../packages/weather-types";
import { useI18n } from "../../i18n/context";
import { FreshnessBadge, RiskBadge, fmtTemp, fmtWind, riskSeverity } from "./WeatherBadge";
import { NO_FORECAST_MESSAGE, weatherStatusDescription } from "../ui/labels";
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
  const { t, hi, statusName, formatLocaleDate } = useI18n();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const fmtClockL = (ts: number | string | null | undefined) =>
    ts == null || ts === "" ? "--" : formatLocaleDate(ts, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const fmtDateL = (iso: string) =>
    formatLocaleDate(`${iso}T00:00:00`, { weekday: "short", day: "2-digit", month: "short" });
  const statusDesc = (freshness: OrgWeatherSummary["shelters"][number]["weather"]["freshness"], providerStatus?: string) => {
    if (!hi) return weatherStatusDescription(freshness, providerStatus);
    if (freshness === "invalid") return "पूर्वानुमान डेटा सत्यापित नहीं हो सका।";
    if (freshness === "stale") return "पूर्वानुमान पुराना है और अद्यतन की प्रतीक्षा में है।";
    if (freshness === "unavailable") {
      return providerStatus === "missing_coords"
        ? "आश्रय स्थल के निर्देशांक दर्ज नहीं हैं। स्थल प्रबंधन में स्थान अद्यतन करें।"
        : "मौसम जानकारी वर्तमान में अनुपलब्ध है।";
    }
    return "पूर्वानुमान अद्यतन है।";
  };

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

  const orgUsableBlankets = summary.stats.orgUsableBlanketStock;
  const totalShortage = summary.shelters.reduce((n, v) => n + v.recommendation.currentShortage, 0);
  const totalExtra = summary.shelters.reduce((n, v) => n + v.recommendation.suggestedAdditional, 0);
  const hasAnyForecast = summary.shelters.some((v) => !!v.weather.forecast);
  const dataQualityIssues = summary.shelters.filter(
    (v) => v.weather.freshness !== "fresh" || v.weather.providerStatus === "missing_coords",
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
          row.maxPrecip = row.maxPrecip === null ? d.precipitationProbMaxPct : Math.max(row.maxPrecip, d.precipitationProbMaxPct);
        }
        map.set(d.date, row);
      }
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  }, [summary.shelters]);

  return (
    <article className="wx-root">
      <div className="between">
        <h2>
          {t("Coordinator cold-risk & Blanket plan", "समन्वयक शीत-जोखिम और कंबल योजना")}{" "}
          <span className="count-pill">{hi ? `${sorted.length} आश्रय स्थल` : `${sorted.length} ${sorted.length === 1 ? "shelter" : "shelters"}`}</span>
        </h2>
        {isAdmin && onRefresh && (
          <button type="button" className="sm" disabled={refreshing} onClick={onRefresh}>
            {refreshing ? t("Updating forecast...", "पूर्वानुमान अद्यतन जारी...") : t("Update forecasts", "पूर्वानुमान अद्यतन करें")}
          </button>
        )}
      </div>

      {!hasAnyForecast && (
        <div className="warning">
          <div className="between">
            <span>{t(NO_FORECAST_MESSAGE, "मौसम जानकारी अभी उपलब्ध नहीं है। प्रशासक पूर्वानुमान अद्यतन शुरू कर सकते हैं।")}</span>
            {isAdmin && onRefresh && (
              <button type="button" className="primary sm" disabled={refreshing} onClick={onRefresh}>
                {refreshing ? t("Updating...", "अद्यतन जारी...") : t("Update forecasts", "पूर्वानुमान अद्यतन करें")}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="wx-kpis">
        <div className="wx-kpi wx-kpi-ok"><small>{t("Available hub blankets", "केंद्र में उपलब्ध कंबल")}</small><strong>{orgUsableBlankets}</strong></div>
        <div className={`wx-kpi ${totalShortage > 0 ? "wx-kpi-crit" : ""}`}><small>{t("Outstanding blanket shortage", "बकाया कंबल कमी")}</small><strong>{totalShortage}</strong></div>
        <div className={`wx-kpi ${totalExtra > 0 ? "wx-kpi-warn" : ""}`}><small>{t("Additional forecast demand", "अतिरिक्त पूर्वानुमान मांग")}</small><strong>{totalExtra}</strong></div>
        <div className={`wx-kpi ${summary.stats.criticalCount > 0 ? "wx-kpi-crit" : ""}`}>
          <small>{t("Critical / High risk shelters", "गंभीर / उच्च जोखिम आश्रय स्थल")}</small>
          <strong>{summary.stats.criticalCount} / {summary.stats.highCount}</strong>
        </div>
      </div>

      {alerts.length > 0 && (
        <div>
          <span className="wx-section-label">{t("Active weather alerts", "सक्रिय मौसम चेतावनियाँ")} ({alerts.length})</span>
          <div className="wx-cards mt-8">
            {alerts.slice(0, 6).map((a) => (
              <div className="wx-block" key={a.dedupKey}>
                <div className="between">
                  <b>{a.title}</b>
                  <span className={`wx-badge wx-risk-${a.severity === "critical" ? "critical" : a.severity === "warning" ? "elevated" : "normal"}`}>
                    {statusName(a.severity)}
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
          <span className="wx-section-label">{t("Forecast unavailable / data quality queue", "पूर्वानुमान अनुपलब्ध / डेटा गुणवत्ता सूची")} ({dataQualityIssues.length})</span>
          <div className="wx-table-wrap mt-8">
            <table>
              <thead>
                <tr>
                  <th>{t("Shelter", "आश्रय स्थल")}</th>
                  <th>{t("Status", "स्थिति")}</th>
                  <th>{t("Last updated", "अंतिम अद्यतन")}</th>
                  <th>{t("Details", "विवरण")}</th>
                </tr>
              </thead>
              <tbody>
                {dataQualityIssues.map((v) => (
                  <tr key={`dq-${v.siteId}`}>
                    <td><b>{v.siteName}</b><small>{v.ward}</small></td>
                    <td><FreshnessBadge freshness={v.weather.freshness} /></td>
                    <td><small>{fmtClockL(v.weather.lastSuccessAt)}</small></td>
                    <td><small>{statusDesc(v.weather.freshness, v.weather.providerStatus)}{v.weather.lastError ? ` ${v.weather.lastError}` : ""}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <span className="wx-section-label">{t("Calculated cold-risk level by shelter (sorted by severity)", "आश्रय स्थल अनुसार शीत-जोखिम स्तर (गंभीरता क्रम में)")}</span>
        {sorted.length === 0 ? (
          <p>{t("No active shelters available in your organization scope.", "आपके संगठन कार्यक्षेत्र में कोई सक्रिय आश्रय स्थल उपलब्ध नहीं है।")}</p>
        ) : (
          <div className="wx-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Shelter", "आश्रय स्थल")}</th>
                  <th>{t("Cold-risk level", "शीत-जोखिम स्तर")}</th>
                  <th>{t("Overnight min", "रात का न्यूनतम")}</th>
                  <th>{t("Exposure", "ठंड अवधि")}</th>
                  <th>{t("Shortage", "कमी")}</th>
                  <th>{t("Forecast demand", "पूर्वानुमान मांग")}</th>
                  <th>{t("Actions", "कार्रवाई")}</th>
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
                        <td>{fmtTemp(minT)}</td>
                        <td>{v.risk.coldExposureHours} {t("h", "घं")}</td>
                        <td>{v.recommendation.currentShortage}</td>
                        <td>{v.recommendation.suggestedAdditional}</td>
                        <td>
                          <div className="row" style={{ flexWrap: "nowrap" }}>
                            <button type="button" className="sm" onClick={() => onSelectSite(v.siteId)}>{t("Inspect", "जाँचें")}</button>
                            <button type="button" className="sm ghost" onClick={() => setExpandedId(open ? null : v.siteId)}>{open ? t("Hide", "छिपाएँ") : t("Details", "विवरण")}</button>
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={7}>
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
        <span className="wx-section-label">{t("Distribution priority recommendations (Blankets)", "वितरण प्राथमिकता सुझाव (कंबल)")}</span>
        {priorities.length === 0 ? (
          <p>{t("No urgent Blanket shortfalls or elevated cold-risk alerts right now.", "वर्तमान में कोई तत्काल कंबल कमी या बढ़ी शीत-जोखिम चेतावनी नहीं है।")}</p>
        ) : (
          <div className="wx-cards">
            {priorities.map((v) => (
              <div className="wx-block" key={`p-${v.siteId}`}>
                <div className="between"><b>{v.siteName}</b><RiskBadge level={v.risk.level} /></div>
                <small>
                  {t("Shortage", "कमी")}: {v.recommendation.currentShortage} | {t("Forecast extra", "अतिरिक्त")}: {v.recommendation.suggestedAdditional} | {t("Overnight min", "रात का न्यूनतम")}: {fmtTemp(v.risk.lowestTempC)}
                </small>
                {v.recommendation.reasons[0] && <p className="mt-8">{v.recommendation.reasons[0]}</p>}
                <div className="row mt-8">
                  <button type="button" className="sm" onClick={() => onSelectSite(v.siteId)}>{t("Open forecast", "पूर्वानुमान खोलें")}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <span className="wx-section-label">{t("Daily forecast (7-day org trend)", "दैनिक पूर्वानुमान (7-दिवसीय संगठन रुझान)")}</span>
        {dailyTrend.length === 0 ? <p>{t("No daily forecast trend available yet.", "अभी कोई दैनिक पूर्वानुमान रुझान उपलब्ध नहीं है।")}</p> : (
          <>
            <div className="mt-8 mb-12">
              <DailyTempChart rows={dailyTrend.map((d) => ({ date: d.date, minTempC: d.minTemp }))} />
            </div>
            <div className="wx-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("Date", "तिथि")}</th>
                    <th>{t("Coldest min temp", "सबसे कम तापमान")}</th>
                    <th>{t("Peak wind", "अधिकतम हवा")}</th>
                    <th>{t("Max precip prob", "अधिकतम वर्षा संभावना")}</th>
                    <th>{t("Shelters reporting", "रिपोर्ट करने वाले आश्रय स्थल")}</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyTrend.map((d) => (
                    <tr key={d.date}>
                      <td>{fmtDateL(d.date)}</td>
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
