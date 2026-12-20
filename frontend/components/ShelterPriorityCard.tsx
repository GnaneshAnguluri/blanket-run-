import React from "react";
import { Lightbulb, MapPin, CloudSnow, ArrowRight } from "lucide-react";
import {
  type Need,
  type Site,
  type State,
  active,
  demand,
  needState,
  sum,
} from "../../packages/shared";
import type { ShelterWeatherView } from "../../packages/weather-types";
import { StatusBadge } from "./Shared";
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
  recommendedAction: string;
};

export function computeShelterPriorityData(
  sh: Site,
  s: State,
  weatherView?: ShelterWeatherView,
): ShelterPriorityData {
  const openNeeds = s.needs.filter(
    (n) => n.site === sh.id && needState(n) !== "cancelled",
  );
  const needIds = new Set(openNeeds.map((n) => n.id));
  const activeRunCount = s.claims.filter(
    (c) => active(c) && needIds.has(c.need),
  ).length;

  const approvedDemand = sum(openNeeds, (n) => n.qty);
  const delivered = sum(openNeeds, (n) => demand(s, n).delivered);
  const reserved = sum(openNeeds, (n) => demand(s, n).reserved);
  const incoming = sum(openNeeds, (n) => demand(s, n).incoming);
  const currentShortage = sum(openNeeds, (n) => demand(s, n).gap);
  const forecastExtra = weatherView?.recommendation.suggestedAdditional ?? 0;
  const totalDemand = approvedDemand + forecastExtra;
  const shortage = currentShortage + forecastExtra;
  const coveragePct =
    totalDemand > 0 ? Math.min(100, Math.round((100 * delivered) / totalDemand)) : null;

  const topNeedPriority = openNeeds.some(
    (n) => n.priority === "Critical" && demand(s, n).gap > 0,
  )
    ? "Critical"
    : openNeeds.some((n) => n.priority === "High" && demand(s, n).gap > 0)
      ? "High"
      : openNeeds.length > 0
        ? "Normal"
        : "None";

  const riskLevel = weatherView?.risk.level ?? "Unknown";
  const freshness = weatherView?.weather.freshness ?? "unavailable";

  let recommendedAction: string;
  if (shortage > 0) {
    recommendedAction = `Review the ${shortage}-item shortage and check nearby collection-point stock for a feasible transfer.`;
  } else if (freshness !== "fresh") {
    recommendedAction =
      "Weather forecast is not fresh; verify local conditions and refresh forecast data before planning.";
  } else if (sh.occupancy == null) {
    recommendedAction =
      "Shelter occupancy is not set; update occupancy so weather-driven demand can be estimated accurately.";
  } else if (riskLevel === "Critical" || riskLevel === "High") {
    recommendedAction =
      "Inspect worsening cold conditions and confirm delivered stock matches current shelter needs.";
  } else if (incoming > 0) {
    recommendedAction = `Track ${incoming} incoming item${incoming === 1 ? "" : "s"} currently in progress to this shelter.`;
  } else {
    recommendedAction = "No urgent shortage recorded. Continue monitoring shelter status and forecasts.";
  }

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
    recommendedAction,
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
  const { site: sh, weatherView } = data;
  const riskLevel = weatherView?.risk.level ?? "Unknown";
  const freshness = weatherView?.weather.freshness ?? "unavailable";
  const overnightMin =
    weatherView?.weather.forecast?.coldestOvernight?.minTempC ??
    weatherView?.risk.lowestTempC ??
    null;

  const badgeLabel =
    data.topNeedPriority !== "None"
      ? data.topNeedPriority
      : riskLevel === "Critical" || riskLevel === "High"
        ? riskLevel
        : sh.status ?? "active";

  const shortageLabel =
    data.shortage >= 20
      ? "Severe"
      : data.shortage > 0
        ? "Open gap"
        : "Covered";
  const shortageTone =
    data.shortage >= 20
      ? "Critical"
      : data.shortage > 0
        ? "High"
        : "Normal";

  const occupancyLabel = sh.occupancy != null ? `${sh.occupancy}` : "Not set";
  const incomingLabel =
    data.incoming > 0 ? `${data.incoming} incoming` : "None confirmed";

  return (
    <article className="panel stack-sm">
      <div className="between">
        <div>
          <h3>{sh.name}</h3>
          <small className="row" style={{ gap: 4 }}>
            <MapPin aria-hidden="true" /> {sh.ward} · ID {sh.id}
            {weatherView?.weather.lastSuccessAt
              ? ` · Updated ${fmtClock(weatherView.weather.lastSuccessAt)}`
              : ""}
          </small>
        </div>
        <div className="row">
          <StatusBadge label={badgeLabel} />
          <StatusBadge label={freshness} />
        </div>
      </div>

      <div className="meta-grid">
        <div>
          <small>Occupancy</small>
          <b className="tabular">{occupancyLabel}</b>
          <small>{sh.occupancy != null ? "Configured count" : "Not assumed as 0"}</small>
        </div>
        <div>
          <small>Estimated demand</small>
          <b className="tabular">{data.totalDemand}</b>
          <small>
            {data.forecastExtra > 0
              ? `${data.approvedDemand} req + ${data.forecastExtra} wx`
              : "Approved requests"}
          </small>
        </div>
        <div>
          <small>Delivered stock</small>
          <b className="tabular">{data.delivered}</b>
          <small>At this shelter</small>
        </div>
        <div>
          <small>Outstanding shortage</small>
          <b className={`tabular${data.shortage > 0 ? " text-danger" : " text-success"}`}>
            {data.shortage}
          </b>
          <small>Items remaining</small>
        </div>
      </div>

      <div>
        <div className="between">
          <small>
            Supply coverage:{" "}
            {data.totalDemand > 0
              ? `${data.delivered} of ${data.totalDemand} covered`
              : "No active request"}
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
          Why this shelter is prioritised
        </small>
        <div className="between">
          <small>Weather exposure ({fmtTemp(overnightMin)} low)</small>
          <StatusBadge label={`${riskLevel} risk`} tone={riskLevel} />
        </div>
        <div className="between">
          <small>Supply shortage</small>
          <StatusBadge label={shortageLabel} tone={shortageTone} />
        </div>
        <div className="between">
          <small>Occupancy data</small>
          <StatusBadge
            label={sh.occupancy != null ? "Configured" : "Missing"}
            tone={sh.occupancy != null ? "Normal" : "Elevated"}
          />
        </div>
        <div className="between">
          <small>Incoming supply</small>
          <StatusBadge
            label={incomingLabel}
            tone={data.incoming > 0 ? "Transit" : "Normal"}
          />
        </div>
      </div>

      <div className="op-item" style={{ borderColor: "var(--primary-border)", background: "var(--primary-soft)" }}>
        <div className="row" style={{ color: "var(--accent-text)", fontWeight: 600, fontSize: "var(--text-xs)" }}>
          <Lightbulb aria-hidden="true" /> Recommended action
        </div>
        <p style={{ fontSize: "var(--text-sm)", color: "var(--text)" }}>
          {data.recommendedAction}
        </p>
        <small>Recommendation only — no inventory has been allocated.</small>
      </div>

      <div className="row">
        <button
          type="button"
          className="primary sm"
          onClick={() => onViewShelter(sh.id)}
        >
          View shelter <ArrowRight />
        </button>
        {onPlanSupply && (
          <button type="button" className="sm" onClick={onPlanSupply}>
            Plan supply
          </button>
        )}
        {onViewWeather && (
          <button type="button" className="sm ghost" onClick={onViewWeather}>
            <CloudSnow /> Weather
          </button>
        )}
      </div>
    </article>
  );
}
