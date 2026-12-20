import React from "react";
import type { ShelterWeatherView } from "../../../packages/weather-types";
import { useI18n } from "../../i18n/context";
import {
  FreshnessBadge, RiskBadge, fmtCoord, fmtTemp, fmtWind, wmoLabel,
} from "./WeatherBadge";
import { DailyTempChart } from "./DailyTempChart";

const WMO_DETAIL_HI: Record<string, string> = {
  "Clear sky": "साफ़ आकाश", "Mainly clear": "मुख्यतः साफ़", "Partly cloudy": "आंशिक बादल", Overcast: "घने बादल",
  Fog: "कोहरा", "Depositing rime fog": "पाले वाला कोहरा", "Light drizzle": "हल्की बूंदाबांदी",
  "Moderate drizzle": "मध्यम बूंदाबांदी", "Dense drizzle": "घनी बूंदाबांदी",
  "Slight rain": "हल्की बारिश", "Moderate rain": "मध्यम बारिश", "Heavy rain": "भारी बारिश",
  "Slight snowfall": "हल्की बर्फ़बारी", "Moderate snowfall": "मध्यम बर्फ़बारी", "Heavy snowfall": "भारी बर्फ़बारी",
  "Slight rain showers": "हल्की बौछारें", "Moderate rain showers": "मध्यम बौछारें", "Violent rain showers": "तेज़ बौछारें",
  Thunderstorm: "आंधी-तूफ़ान", "Thunderstorm with hail": "ओलों के साथ तूफ़ान", "Severe hail thunderstorm": "गंभीर ओलावृष्टि तूफ़ान",
};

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
  const { t, hi, statusName, weatherCodeName, formatLocaleDate } = useI18n();
  const fmtClockL = (ts: number | string | null | undefined) =>
    ts == null || ts === "" ? "--" : formatLocaleDate(ts, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const fmtDateL = (iso: string) =>
    formatLocaleDate(`${iso}T00:00:00`, { weekday: "short", day: "2-digit", month: "short" });
  const fmtWmo = (code: number | null | undefined) => {
    const raw = wmoLabel(code);
    return hi ? (WMO_DETAIL_HI[raw] ?? weatherCodeName(raw)) : raw;
  };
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
      ? t("No coordinates configured for this shelter; cannot fetch a forecast.", "इस आश्रय स्थल के निर्देशांक दर्ज नहीं हैं; पूर्वानुमान प्राप्त नहीं किया जा सकता।")
      : weather.freshness === "invalid"
        ? t("Last weather response failed validation and was quarantined.", "अंतिम मौसम डेटा सत्यापन में विफल रहा और अलग रखा गया है।")
        : t("No forecast fetched yet for this shelter.", "इस आश्रय स्थल के लिए अभी कोई पूर्वानुमान नहीं लिया गया है।");

  const blanketStats: Array<[string, number]> = [
    [t("Approved demand", "स्वीकृत मांग"), rec.approvedDemand],
    [t("Delivered stock", "वितरित भंडार"), rec.deliveredStock],
    [t("Incoming stock", "आ रहा भंडार"), rec.incomingStock],
    [t("Current shortage", "वर्तमान कमी"), rec.currentShortage],
    [t("Forecast extra", "पूर्वानुमान अतिरिक्त"), rec.forecastAdditionalDemand],
    [t("Suggested addl.", "सुझाया गया अतिरिक्त"), rec.suggestedAdditional],
  ];

  return (
    <article className="wx-root">
      <div className="between">
        <div>
          <h2>{view.siteName} <span>{view.ward}</span></h2>
          <small>{t("Shelter status", "आश्रय स्थल स्थिति")}: {statusName(view.status)}</small>
        </div>
        <div className="row">
          <RiskBadge level={risk.level} />
          <FreshnessBadge freshness={weather.freshness} />
          {onClose && <button type="button" className="sm" onClick={onClose}>{t("Close", "बंद करें")}</button>}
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
                {refreshing ? t("Updating forecast...", "पूर्वानुमान अद्यतन जारी...") : t("Update forecast", "पूर्वानुमान अद्यतन करें")}
              </button>
            )}
          </div>
        </div>
      )}

      {fc && weather.freshness === "stale" && (
        <div className="warning">
          {hi
            ? `पुराना पूर्वानुमान: ${fmtClockL(weather.lastSuccessAt ?? fc.fetchedAt)} का अंतिम सहेजा गया डेटा दिखाया जा रहा है।`
            : `Stale forecast: showing last saved observation from ${fmtClockL(weather.lastSuccessAt ?? fc.fetchedAt)}.`}
        </div>
      )}

      <div className="wx-grid-2">
        <div className="wx-block">
          <span className="wx-section-label">{t("Current conditions (Open-Meteo)", "वर्तमान स्थिति (Open-Meteo)")}</span>
          {cur ? (
            <>
              <div className="between">
                <span className="wx-temp-main">{fmtTemp(cur.temperatureC)}</span>
                <small>{fmtWmo(cur.weatherCode)}</small>
              </div>
              <div className="wx-metrics-mini">
                <div><small>{t("Feels like", "अनुभव तापमान")}</small><b>{fmtTemp(cur.apparentTemperatureC)}</b></div>
                <div><small>{t("Wind", "हवा")}</small><b>{fmtWind(cur.windSpeedKmh)}</b></div>
                <div>
                  <small>{t("Humidity", "नमी")}</small>
                  <b>{cur.relativeHumidityPct != null ? `${Math.round(cur.relativeHumidityPct)}%` : "--"}</b>
                </div>
              </div>
              <small className="mt-8">{t("Last updated", "अंतिम अद्यतन")}: {fmtClockL(cur.time)}</small>
            </>
          ) : <p>{t("Current conditions unavailable.", "वर्तमान मौसम स्थिति अनुपलब्ध है।")}</p>}
        </div>

        <div className="wx-block">
          <span className="wx-section-label">{t("Overnight forecast", "रात का पूर्वानुमान")}</span>
          {night ? (
            <>
              <div className="between">
                <span className="wx-temp-main">{fmtTemp(night.minTempC)}</span>
                <small>{fmtDateL(night.nightDate)}</small>
              </div>
              <div className="wx-metrics-mini">
                <div><small>{t("Feels min", "न्यूनतम अनुभव")}</small><b>{fmtTemp(night.minApparentC)}</b></div>
                <div><small>{t("Exposure hrs", "ठंड के घंटे")}</small><b>{night.hoursBelowThreshold} {t("h", "घं")}</b></div>
                <div><small>{t("Max wind", "अधिकतम हवा")}</small><b>{fmtWind(night.maxWindKmh)}</b></div>
              </div>
              <small className="mt-8">{t("Window", "अवधि")}: {fmtClockL(night.startTime)} {t("to", "से")} {fmtClockL(night.endTime)}</small>
            </>
          ) : <p>{t("Overnight forecast window unavailable.", "रात का पूर्वानुमान उपलब्ध नहीं है।")}</p>}
        </div>
      </div>

      <div className="wx-grid-2">
        <div className="wx-block">
          <span className="wx-section-label">{t("Calculated cold-risk level", "गणित शीत-जोखिम स्तर")}</span>
          <div className="row">
            <RiskBadge level={risk.level} />
            <b>{t("Score", "स्कोर")}: {Math.round(risk.score)} / 100</b>
            <small>{t("Confidence", "विश्वसनीयता")}: {risk.confidence}</small>
            <small>{t("Data", "डेटा")}: {risk.dataQuality}</small>
          </div>
          {risk.factors.length > 0 ? (
            <ul className="wx-list">{risk.factors.map((f, i) => <li key={i}>{f}</li>)}</ul>
          ) : <p className="mt-8">{t("No contributing cold-risk factors recorded.", "शीत-जोखिम का कोई कारण दर्ज नहीं।")}</p>}
          <p className="wx-disclaimer">{risk.disclaimer}</p>
        </div>

        <div className="wx-block">
          <span className="wx-section-label">{t("Suggested blanket requirement", "सुझाई गई कंबल आवश्यकता")}</span>
          <small>{t("Occupancy", "उपस्थिति")}: {rec.occupancy != null ? rec.occupancy : t("Not set", "दर्ज नहीं")}</small>
          <div className="wx-metrics-mini">
            {blanketStats.map(([label, val]) => (
              <div key={label}><small>{label}</small><b>{val} {t("Blankets", "कंबल")}</b></div>
            ))}
          </div>
          {rec.reasons.length > 0 && <ul className="wx-list">{rec.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
        </div>
      </div>

      <div>
        <span className="wx-section-label">{t("Daily forecast (7-day outlook)", "दैनिक पूर्वानुमान (7-दिवसीय अनुमान)")}</span>
        {fc && fc.daily.length > 0 ? (
          <>
            <div className="mt-8 mb-12">
              <DailyTempChart rows={fc.daily.map((d) => ({ date: d.date, minTempC: d.tempMinC, maxTempC: d.tempMaxC }))} />
            </div>
            <div className="wx-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("Date", "तिथि")}</th>
                    <th>{t("Condition", "मौसम")}</th>
                    <th>{t("Min / Max", "न्यूनतम / अधिकतम")}</th>
                    <th>{t("Feels min", "न्यूनतम अनुभव")}</th>
                    <th>{t("Wind / Gusts", "हवा / झोंके")}</th>
                    <th>{t("Precip prob", "वर्षा संभावना")}</th>
                  </tr>
                </thead>
                <tbody>
                  {fc.daily.map((d) => (
                    <tr key={d.date}>
                      <td>{fmtDateL(d.date)}</td>
                      <td>{fmtWmo(d.weatherCode)}</td>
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
        ) : <p>{t("Daily forecast unavailable.", "दैनिक पूर्वानुमान अनुपलब्ध है।")}</p>}
      </div>

      <div className="wx-meta">
        <span>{t("Requested coords", "अनुरोधित निर्देशांक")}: {fmtCoord(weather.requestedLocation)}</span>
        <span>{t("Grid coords", "ग्रिड निर्देशांक")}: {fmtCoord(weather.gridLocation ?? fc?.gridLocation)}</span>
        {gridShift && <span>{t("(Grid snapped to nearest Open-Meteo cell)", "(निकटतम Open-Meteo ग्रिड सेल पर)")}</span>}
        <span>{t("Elevation", "ऊँचाई")}: {elev != null ? `${Math.round(elev)} m` : "--"}</span>
        <span>{t("Timezone", "समय क्षेत्र")}: {weather.timezone || fc?.timezone || "--"}</span>
        <span>{t("Last success", "अंतिम सफलता")}: {fmtClockL(weather.lastSuccessAt)}</span>
        {weather.consecutiveFailures > 0 && <span className="text-danger">{t("Failures", "विफलताएँ")}: {weather.consecutiveFailures}</span>}
        {weather.lastError && <span className="text-danger">{t("Last error", "अंतिम त्रुटि")}: {weather.lastError}</span>}
      </div>
    </article>
  );
}
