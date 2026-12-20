import React, { useMemo, useState } from "react";
import type { State } from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { useI18n } from "../i18n/context";
import { riskSeverity } from "./weather/WeatherBadge";
import { useWeatherContext } from "./weather/weatherContext";
import {
  ShelterPriorityCard,
  computeShelterPriorityData,
} from "./ShelterPriorityCard";
import { EmptyState, FilterBar, SearchInput } from "./Shared";

type PriorityFilter =
  | "all"
  | "critical"
  | "high"
  | "shortage"
  | "stale";

export function ShelterPriorityQueue({
  s,
  weatherSummary,
  onSelectShelter,
  onPlanSupply,
  onViewWeather,
}: {
  s: State;
  weatherSummary: OrgWeatherSummary | null;
  onSelectShelter: (siteId: string) => void;
  onPlanSupply?: () => void;
  onViewWeather?: () => void;
}) {
  const { t } = useI18n();
  const { weatherConfig } = useWeatherContext();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PriorityFilter>("all");
  const [sortBy, setSortBy] = useState<"shortage" | "weather" | "name">("shortage");

  const weatherBySite = useMemo(() => {
    const map = new Map(
      (weatherSummary?.shelters ?? []).map((v) => [v.siteId, v]),
    );
    return map;
  }, [weatherSummary]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (s.sites ?? [])
      .filter((x) => x.kind === "shelter")
      .map((sh) =>
        computeShelterPriorityData(sh, s, weatherBySite.get(sh.id), weatherConfig),
      )
      .filter((d) => {
        const risk = d.weatherView?.risk.level ?? "Unknown";
        const fresh = d.weatherView?.weather.freshness ?? "unavailable";
        if (filter === "critical") {
          return d.topNeedPriority === "Critical" || risk === "Critical";
        }
        if (filter === "high") {
          return d.topNeedPriority === "High" || risk === "High";
        }
        if (filter === "shortage") return d.shortage > 0;
        if (filter === "stale") return fresh !== "fresh" || d.site.occupancy == null;
        return true;
      })
      .filter((d) => {
        if (!q) return true;
        return `${d.site.name} ${d.site.ward} ${d.site.id}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.site.name.localeCompare(b.site.name);
        if (sortBy === "weather") {
          const rDiff =
            riskSeverity(b.weatherView?.risk.level ?? "Unknown") -
            riskSeverity(a.weatherView?.risk.level ?? "Unknown");
          return rDiff !== 0 ? rDiff : b.shortage - a.shortage;
        }
        return b.shortage - a.shortage || a.site.name.localeCompare(b.site.name);
      });
  }, [s, weatherBySite, weatherConfig, filter, search, sortBy]);

  return (
    <div className="stack-sm">
      <div className="between">
        <h2>
          {t("Unified shelter priority queue", "एकीकृत आश्रय स्थल प्राथमिकता सूची")}{" "}
          <span className="count-pill">{items.length}</span>
        </h2>
        <select
          aria-label={t("Sort priority queue", "प्राथमिकता सूची क्रमबद्ध करें")}
          style={{ width: "auto", minWidth: 160 }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "shortage" | "weather" | "name")}
        >
          <option value="shortage">{t("Sort: Shortage", "क्रम: कमी")}</option>
          <option value="weather">{t("Sort: Weather risk", "क्रम: मौसम जोखिम")}</option>
          <option value="name">{t("Sort: Name", "क्रम: नाम")}</option>
        </select>
      </div>

      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t("Search shelters...", "आश्रय स्थल खोजें...")}
        />
        <div className="tabs" role="tablist" aria-label={t("Filter priority queue", "प्राथमिकता सूची फ़िल्टर करें")}>
          {(
            [
              ["all", t("All", "सभी")],
              ["critical", t("Critical", "गंभीर")],
              ["high", t("High", "उच्च")],
              ["shortage", t("Outstanding shortage", "बकाया कमी")],
              ["stale", t("Missing or outdated data", "अधूरा या पुराना डेटा")],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={filter === k}
              className={filter === k ? "tab active" : "tab"}
              onClick={() => setFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </FilterBar>

      {!items.length ? (
        <EmptyState
          title={t("No shelters match this filter", "इस फ़िल्टर से कोई आश्रय स्थल मेल नहीं खाता")}
          description={t(
            "Try clearing search text or switching priority filters.",
            "खोज पाठ हटाएं या प्राथमिकता फ़िल्टर बदलकर देखें।",
          )}
        />
      ) : (
        <div className="grid two">
          {items.map((d) => (
            <ShelterPriorityCard
              key={d.site.id}
              data={d}
              onViewShelter={onSelectShelter}
              onPlanSupply={onPlanSupply}
              onViewWeather={onViewWeather}
            />
          ))}
        </div>
      )}
    </div>
  );
}
