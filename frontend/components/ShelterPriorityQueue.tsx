import React, { useMemo, useState } from "react";
import type { State } from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { riskSeverity } from "./weather/WeatherBadge";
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
    return s.sites
      .filter((x) => x.kind === "shelter")
      .map((sh) => computeShelterPriorityData(sh, s, weatherBySite.get(sh.id)))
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
  }, [s, weatherBySite, filter, search, sortBy]);

  return (
    <div className="stack-sm">
      <div className="between">
        <h2>
          Unified shelter priority queue{" "}
          <span className="count-pill">{items.length}</span>
        </h2>
        <select
          aria-label="Sort priority queue"
          style={{ width: "auto", minWidth: 160 }}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as "shortage" | "weather" | "name")}
        >
          <option value="shortage">Sort: Shortage</option>
          <option value="weather">Sort: Weather risk</option>
          <option value="name">Sort: Name</option>
        </select>
      </div>

      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search shelters..."
        />
        <div className="tabs" role="tablist" aria-label="Filter priority queue">
          {(
            [
              ["all", "All"],
              ["critical", "Critical"],
              ["high", "High"],
              ["shortage", "Outstanding shortage"],
              ["stale", "Missing or outdated data"],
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
          title="No shelters match this filter"
          description="Try clearing search text or switching priority filters."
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
