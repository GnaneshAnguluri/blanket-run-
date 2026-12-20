import React, { useMemo } from "react";
import {
  type State,
  clean,
  demand,
  distance,
  isActiveSite,
  isOpenNeed,
  stock,
} from "../../packages/shared";
import { EmptyState, StatusBadge } from "./Shared";

type PlannerSuggestion = {
  id: string;
  needId: string;
  shelterName: string;
  shelterWard: string;
  item: string;
  priority: string;
  shortage: number;
  incoming: number;
  occupancy: number | null;
  sourceName: string | null;
  sourceLotId: string | null;
  sourceAvailable: number;
  distanceKm: number | null;
  suggestedQty: number;
  reasons: string[];
};

const PRIORITY_RANK: Record<string, number> = {
  Critical: 3,
  High: 2,
  Normal: 1,
};

/**
 * Coordinator-facing read-only Relief Distribution Planner.
 * Generates transparent transfer suggestions from real state data only.
 * Never allocates, reserves, dispatches, or creates claims automatically.
 */
export function DistributionPlanner({ s }: { s: State }) {
  const suggestions = useMemo<PlannerSuggestion[]>(() => {
    const activePoints = s.sites.filter(
      (x) => x.kind === "point" && isActiveSite(x),
    );
    const pointMap = new Map(activePoints.map((x) => [x.id, x]));
    const siteMap = new Map(s.sites.map((x) => [x.id, x]));

    const openNeeds = s.needs
      .filter((n) => isOpenNeed(n) && demand(s, n).gap > 0)
      .sort(
        (a, b) =>
          (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0) ||
          demand(s, b).gap - demand(s, a).gap,
      );

    const rows: PlannerSuggestion[] = [];
    for (const n of openNeeds) {
      const sh = siteMap.get(n.site);
      if (!sh || !isActiveSite(sh)) continue;
      const d = demand(s, n);
      const validCoords = Number.isFinite(sh.lat) && Number.isFinite(sh.lng);

      const candidateLots = s.lots
        .filter((l) => {
          if (!clean(l) || l.item !== n.item || !pointMap.has(l.site)) return false;
          if (n.size !== "Any" && l.size !== n.size) return false;
          return l.warmth >= n.warmth && stock(s, l).left > 0;
        })
        .map((l) => {
          const pt = pointMap.get(l.site)!;
          const dist =
            validCoords && Number.isFinite(pt.lat) && Number.isFinite(pt.lng)
              ? distance(pt, sh)
              : null;
          return { l, pt, avail: stock(s, l).left, dist };
        })
        .sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999) || b.avail - a.avail);

      const best = candidateLots[0] ?? null;
      const reasons: string[] = [
        `${n.priority} request with ${d.gap} ${n.item} still short (${d.incoming} incoming).`,
      ];
      if (best) {
        const distNote =
          best.dist !== null ? `${best.dist.toFixed(1)} km away` : "distance unavailable";
        reasons.push(
          `Nearest usable lot ${best.l.id} at ${best.pt.name} has ${best.avail} unallocated (${distNote}).`,
        );
      } else {
        reasons.push(
          "No matching clean, unallocated stock found at active collection points.",
        );
      }
      if (sh.occupancy == null) {
        reasons.push("Shelter occupancy is not set (not assumed as zero).");
      }

      rows.push({
        id: `${n.id}-${best?.l.id ?? "none"}`,
        needId: n.id,
        shelterName: sh.name,
        shelterWard: sh.ward,
        item: n.item,
        priority: n.priority,
        shortage: d.gap,
        incoming: d.incoming,
        occupancy: sh.occupancy ?? null,
        sourceName: best?.pt.name ?? null,
        sourceLotId: best?.l.id ?? null,
        sourceAvailable: best?.avail ?? 0,
        distanceKm: best?.dist ?? null,
        suggestedQty: best ? Math.min(d.gap, best.avail) : 0,
        reasons,
      });
    }
    return rows;
  }, [s]);

  return (
    <article>
      <div className="panel-header">
        <div>
          <h2>
            Relief distribution planner{" "}
            <span className="count-pill">{suggestions.length}</span>
          </h2>
          <small className="mt-4">
            Advisory suggestions only — no automatic reservation, allocation, or
            dispatch is performed.
          </small>
        </div>
      </div>

      {!suggestions.length ? (
        <EmptyState
          title="No unmet shortages found"
          description="All active shelter requests are currently covered."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Shelter &amp; Request</th>
                <th>Priority</th>
                <th>Shortage / Incoming</th>
                <th>Suggested Source Hub</th>
                <th>Distance</th>
                <th>Suggested Qty</th>
                <th>Rationale</th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.shelterName}</b>
                    <small>
                      {r.shelterWard} · {r.item} ({r.needId})
                    </small>
                  </td>
                  <td>
                    <StatusBadge label={r.priority} />
                  </td>
                  <td className="tabular">
                    <b>{r.shortage} short</b>
                    <small>{r.incoming} incoming</small>
                  </td>
                  <td>
                    {r.sourceName ? (
                      <>
                        <b>{r.sourceName}</b>
                        <small>
                          {r.sourceLotId} · {r.sourceAvailable} free
                        </small>
                      </>
                    ) : (
                      <small className="text-warning">No matching stock</small>
                    )}
                  </td>
                  <td className="tabular">
                    {r.distanceKm !== null ? `${r.distanceKm.toFixed(1)} km` : "Unavailable"}
                  </td>
                  <td className="tabular">
                    <b>{r.suggestedQty > 0 ? r.suggestedQty : "-"}</b>
                  </td>
                  <td>
                    <small>{r.reasons.join(" ")}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}
