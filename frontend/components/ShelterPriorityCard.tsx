import React from "react";
import { MapPin, CloudSnow, ArrowRight } from "lucide-react";
import {
  type Need,
  type Site,
  type State,
  active,
  demand,
  effectiveNeedPriority,
  isOpenNeed,
  sum,
} from "../../packages/shared";
import type {
  ShelterWeatherView,
  WeatherConfig,
} from "../../packages/weather-types";
import { useI18n } from "../i18n/context";
import { StatusBadge } from "./Shared";
import { weatherStatusLabel } from "./ui/labels";
import { fmtClock, fmtTemp } from "./weather/WeatherBadge";

export type ShelterPriorityData = {
  site: Site;
  weatherView?: ShelterWeatherView;
  approvedDemand: number;
  forecastExtra: number;
  totalDemand: number;
  delivered: number;
  reserved: number;
  incoming: number;
  shortage: number;
  coveragePct: number | null;
  topNeedPriority: "Critical" | "High" | "Normal" | "None";
  openNeeds: Need[];
  activeRunCount: number;
};

export function computeShelterPriorityData(
  sh: Site,
  s: State,
  weatherView?: ShelterWeatherView,
  weatherConfig?: WeatherConfig,
): ShelterPriorityData {
  const needs = s.needs ?? [];
  const claims = s.claims ?? [];
  const openNeeds = needs.filter((n) => n.site === sh.id && isOpenNeed(n));
  const needIds = new Set(openNeeds.map((n) => n.id));
  const activeRunCount = claims.filter(
    (c) => active(c) && needIds.has(c.need),
  ).length;
  const wxMap = weatherView?.weather
    ? { [sh.id]: weatherView.weather }
    : undefined;

  const approvedDemand = sum(openNeeds, (n) => n.qty);
  const delivered = sum(openNeeds, (n) => demand(s, n).delivered);
  const reserved = sum(openNeeds, (n) => demand(s, n).reserved);
  const incoming = sum(openNeeds, (n) => demand(s, n).incoming);
  const shortage = sum(openNeeds, (n) => demand(s, n).gap);
  const forecastExtra = weatherView?.recommendation.suggestedAdditional ?? 0;
  const totalDemand = approvedDemand;
  const coveragePct =
    totalDemand > 0 ? Math.min(100, Math.round((100 * delivered) / totalDemand)) : null;

  const topNeedPriority = openNeeds.some(
    (n) =>
      effectiveNeedPriority(s, n, wxMap, weatherConfig) === "Critical" &&
      demand(s, n).gap > 0,
  )
    ? "Critical"
    : openNeeds.some(
          (n) =>
            effectiveNeedPriority(s, n, wxMap, weatherConfig) === "High" &&
            demand(s, n).gap > 0,
        )
      ? "High"
      : openNeeds.length > 0
        ? "Normal"
        : "None";

  return {
    site: sh,
    weatherView,
    approvedDemand,
    forecastExtra,
    totalDemand,
    delivered,
    reserved,
    incoming,
    shortage,
    coveragePct,
    topNeedPriority,
    openNeeds,
    activeRunCount,
  };
}

export function ShelterPriorityCard({
  data,
  onViewShelter,
  onPlanSupply,
  onViewWeather,
}: {
  data: ShelterPriorityData;
  onViewShelter: (siteId: string) => void;
  onPlanSupply?: () => void;
  onViewWeather?: () => void;
}) {
  const { t, hi, lang } = useI18n();
  const { site: sh, weatherView } = data;
  const riskLevel = weatherView?.risk.level ?? "Unknown";
  const freshness = weatherView?.weather.freshness ?? "unavailable";
  const overnightMin =
    weatherView?.weather.forecast?.coldestOvernight?.minTempC ??
    weatherView?.risk.lowestTempC ??
    null;

  const badgeLabel =
    data.topNeedPriority === "Critical" || riskLevel === "Critical"
      ? "Critical"
      : data.topNeedPriority === "High" || riskLevel === "High"
        ? "High"
        : data.topNeedPriority !== "None"
          ? data.topNeedPriority
          : sh.status ?? "active";

  const shortageLabel =
    data.shortage >= 20
      ? "Severe shortage"
      : data.shortage > 0
        ? "Shortage open"
        : "No shortage";
  const shortageTone =
    data.shortage >= 20
      ? "Critical"
      : data.shortage > 0
        ? "High"
        : "Normal";

  const occupancyLabel = sh.occupancy != null ? `${sh.occupancy}` : t("Not set", "दर्ज नहीं");
  const incomingLabel =
    data.incoming > 0
      ? hi
        ? `${data.incoming} मार्ग में`
        : `${data.incoming} incoming`
      : "None confirmed";

  return (
    <article className="panel stack-sm">
      <div className="between">
        <div>
          <h3>{sh.name}</h3>
          <small className="row" style={{ gap: 4 }}>
            <MapPin aria-hidden="true" /> {sh.ward} · ID {sh.id}
            {weatherView?.weather.lastSuccessAt
              ? ` · ${t("Updated", "अद्यतन")} ${fmtClock(weatherView.weather.lastSuccessAt)}`
              : ""}
          </small>
        </div>
        <div className="row">
          <StatusBadge label={badgeLabel} />
          {freshness !== "fresh" && (
            <StatusBadge
              label={weatherStatusLabel(freshness, lang)}
              tone={freshness === "invalid" ? "Critical" : "Elevated"}
            />
          )}
        </div>
      </div>

      <div className="meta-grid">
        <div>
          <small>{t("Occupancy", "उपस्थिति")}</small>
          <b className="tabular">{occupancyLabel}</b>
          <small>{sh.occupancy != null ? t("Current count", "वर्तमान संख्या") : t("Update in Sites", "स्थल प्रबंधन में दर्ज करें")}</small>
        </div>
        <div>
          <small>{t("Approved demand (all items)", "स्वीकृत माँग (सभी वस्तुएँ)")}</small>
          <b className="tabular">{data.totalDemand}</b>
          <small>
            {data.forecastExtra > 0
              ? hi
                ? `कंबल पूर्वानुमान अतिरिक्त: +${data.forecastExtra}`
                : `Blanket forecast extra: +${data.forecastExtra}`
              : t("Open approved requests", "खुले स्वीकृत अनुरोध")}
          </small>
        </div>
        <div>
          <small>{t("Delivered / received stock", "वितरित / प्राप्त भंडार")}</small>
          <b className="tabular">{data.delivered}</b>
          <small>{t("At this shelter", "इस आश्रय स्थल पर")}</small>
        </div>
        <div>
          <small>{t("Outstanding shortage", "बकाया कमी")}</small>
          <b className={`tabular${data.shortage > 0 ? " text-danger" : " text-success"}`}>
            {data.shortage}
          </b>
          <small>{t("Items remaining", "शेष वस्तुएँ")}</small>
        </div>
      </div>

      <div>
        <div className="between">
          <small>
            {t("Supply coverage", "आपूर्ति कवरेज")}:{" "}
            {data.totalDemand > 0
              ? hi
                ? `${data.totalDemand} में से ${data.delivered} पूर्ण`
                : `${data.delivered} of ${data.totalDemand} covered`
              : t("No active request", "कोई सक्रिय अनुरोध नहीं")}
          </small>
          <b className="tabular" style={{ fontSize: "var(--text-xs)" }}>
            {data.coveragePct != null ? `${data.coveragePct}%` : "—"}
          </b>
        </div>
        <div className="bar">
          <i style={{ width: `${data.coveragePct ?? 0}%` }} />
        </div>
      </div>

      <div className="op-item" style={{ gap: 6 }}>
        <small style={{ fontWeight: 600, color: "var(--text)" }}>
          {t("Why this shelter is prioritised", "इस आश्रय स्थल को प्राथमिकता क्यों दी गई है")}
        </small>
        <div className="between">
          <small>{t("Weather exposure", "मौसम जोखिम")} ({fmtTemp(overnightMin)} {t("low", "न्यूनतम")})</small>
          <StatusBadge label={`${riskLevel} risk`} tone={riskLevel} />
        </div>
        <div className="between">
          <small>{t("Supply shortage", "आपूर्ति कमी")}</small>
          <StatusBadge label={shortageLabel} tone={shortageTone} />
        </div>
        <div className="between">
          <small>{t("Occupancy data", "उपस्थिति डेटा")}</small>
          <StatusBadge
            label={sh.occupancy != null ? "Recorded" : "Not recorded"}
            tone={sh.occupancy != null ? "Normal" : "Elevated"}
          />
        </div>
        <div className="between">
          <small>{t("Incoming supply", "आने वाली आपूर्ति")}</small>
          <StatusBadge
            label={incomingLabel}
            tone={data.incoming > 0 ? "Transit" : "Normal"}
          />
        </div>
      </div>

      <div className="row">
        <button
          type="button"
          className="primary sm"
          onClick={() => onViewShelter(sh.id)}
        >
          {t("View shelter", "आश्रय स्थल देखें")} <ArrowRight />
        </button>
        {onPlanSupply && (
          <button type="button" className="sm" onClick={onPlanSupply}>
            {t("Prepare supply proposal", "आपूर्ति प्रस्ताव तैयार करें")}
          </button>
        )}
        {onViewWeather && (
          <button type="button" className="sm ghost" onClick={onViewWeather}>
            <CloudSnow /> {t("Weather", "मौसम")}
          </button>
        )}
      </div>
    </article>
  );
}
