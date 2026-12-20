import React, { useMemo } from "react";
import {
  type State,
  clean,
  demand,
  distance,
  effectiveNeedPriority,
  isActiveSite,
  isOpenNeed,
  stock,
} from "../../packages/shared";
import { evaluateMatchWeather } from "../../packages/weather-policy";
import { useI18n } from "../i18n/context";
import { EmptyState, StatusBadge } from "./Shared";
import { useWeatherContext } from "./weather/weatherContext";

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
  const { t, hi, itemName, statusName } = useI18n();
  const { weatherMap, weatherConfig } = useWeatherContext();
  const suggestions = useMemo<PlannerSuggestion[]>(() => {
    const sites = s.sites ?? [];
    const lots = s.lots ?? [];
    const needs = s.needs ?? [];
    const activePoints = sites.filter(
      (x) => x.kind === "point" && isActiveSite(x),
    );
    const pointMap = new Map(activePoints.map((x) => [x.id, x]));
    const siteMap = new Map(sites.map((x) => [x.id, x]));
    const remaining = new Map<string, number>();
    for (const l of lots) {
      if (clean(l) && pointMap.has(l.site)) {
        const left = stock(s, l).left;
        if (left > 0) remaining.set(l.id, left);
      }
    }

    const openNeeds = needs
      .filter((n) => isOpenNeed(n) && demand(s, n).gap > 0)
      .sort(
        (a, b) =>
          (PRIORITY_RANK[effectiveNeedPriority(s, b, weatherMap, weatherConfig)] || 0) -
            (PRIORITY_RANK[effectiveNeedPriority(s, a, weatherMap, weatherConfig)] || 0) ||
          demand(s, b).gap - demand(s, a).gap,
      );

    const rows: PlannerSuggestion[] = [];
    for (const n of openNeeds) {
      const sh = siteMap.get(n.site);
      if (!sh || !isActiveSite(sh)) continue;
      const d = demand(s, n);
      const validCoords = Number.isFinite(sh.lat) && Number.isFinite(sh.lng);

      const candidateLots = lots
        .map((l) => {
          const avail = remaining.get(l.id) ?? 0;
          if (avail <= 0 || l.item !== n.item) return null;
          if (n.size !== "Any" && l.size !== n.size) return null;
          const wx = evaluateMatchWeather(
            l.warmth,
            n.warmth,
            false,
            weatherMap?.[n.site],
            s.low,
            weatherConfig,
            l.item,
          );
          if (!wx.eligible) return null;
          const pt = pointMap.get(l.site);
          if (!pt) return null;
          const dist =
            validCoords && Number.isFinite(pt.lat) && Number.isFinite(pt.lng)
              ? distance(pt, sh)
              : null;
          return { l, pt, avail, dist, wx };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity) || b.avail - a.avail);

      const best = candidateLots[0] ?? null;
      const suggestedQty = best ? Math.min(d.gap, best.avail) : 0;
      if (best && suggestedQty > 0) {
        remaining.set(best.l.id, best.avail - suggestedQty);
      }
      const effectivePriority = effectiveNeedPriority(s, n, weatherMap, weatherConfig);
      const reasons: string[] = [
        hi
          ? `${statusName(effectivePriority)} अनुरोध: ${d.gap} ${itemName(n.item)} की कमी (${d.incoming} आ रहा है)।`
          : `${effectivePriority} request with ${d.gap} ${n.item} still short (${d.incoming} incoming).`,
      ];
      if (best) {
        const distNote =
          best.dist !== null
            ? hi
              ? `${best.dist.toFixed(1)} किमी सीधी दूरी`
              : `${best.dist.toFixed(1)} km straight-line`
            : t("distance unavailable", "दूरी उपलब्ध नहीं");
        reasons.push(
          hi
            ? `निकटतम उपयोगी लॉट ${best.l.id} (${best.pt.name}) में ${best.avail} आवंटन-मुक्त इकाइयाँ (${distNote})।`
            : `Nearest usable lot ${best.l.id} at ${best.pt.name} has ${best.avail} unallocated (${distNote}).`,
        );
        if (best.wx.minTempC !== null) reasons.push(best.wx.explanation);
      } else {
        reasons.push(
          t(
            "No matching clean, unallocated stock found at active collection points.",
            "सक्रिय संग्रह केंद्रों पर कोई उपयुक्त स्वच्छ एवं आवंटन-मुक्त उपलब्ध भंडार नहीं मिला।",
          ),
        );
      }
      if (sh.occupancy == null) {
        reasons.push(t("Shelter occupancy not set.", "आश्रय स्थल की उपस्थिति दर्ज नहीं है।"));
      }

      rows.push({
        id: `${n.id}-${best?.l.id ?? "none"}`,
        needId: n.id,
        shelterName: sh.name,
        shelterWard: sh.ward,
        item: n.item,
        priority: effectivePriority,
        shortage: d.gap,
        incoming: d.incoming,
        occupancy: sh.occupancy ?? null,
        sourceName: best?.pt.name ?? null,
        sourceLotId: best?.l.id ?? null,
        sourceAvailable: best?.avail ?? 0,
        distanceKm: best?.dist ?? null,
        suggestedQty,
        reasons,
      });
    }
    return rows;
  }, [s, weatherMap, weatherConfig, t, hi, itemName, statusName]);

  return (
    <article>
      <div className="panel-header">
        <div>
          <h2>
            {t("Relief distribution planner", "राहत वितरण योजनाकार")}{" "}
            <span className="count-pill">{suggestions.length}</span>
          </h2>
          <small className="mt-4">
            {t(
              "Suggested transfers based on open shortages and nearby hub stock.",
              "खुली कमियों और निकटतम संग्रह केंद्र के उपलब्ध भंडार पर आधारित सुझाए गए स्थानांतरण।",
            )}
          </small>
        </div>
      </div>

      {!suggestions.length ? (
        <EmptyState
          title={t("No unmet shortages found", "कोई अपूर्ण कमी नहीं मिली")}
          description={t(
            "All active shelter requests are currently covered.",
            "सभी सक्रिय आश्रय स्थल अनुरोध वर्तमान में पूरे हैं।",
          )}
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("Shelter & Request", "आश्रय स्थल और अनुरोध")}</th>
                <th>{t("Priority", "प्राथमिकता")}</th>
                <th>{t("Shortage / Incoming", "कमी / आ रहा है")}</th>
                <th>{t("Suggested Source Hub", "सुझाया गया स्रोत केंद्र")}</th>
                <th>{t("Distance", "दूरी")}</th>
                <th>{t("Suggested Qty", "सुझाई गई मात्रा")}</th>
                <th>{t("Rationale", "तर्क")}</th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.shelterName}</b>
                    <small>
                      {r.shelterWard} · {itemName(r.item)} ({r.needId})
                    </small>
                  </td>
                  <td>
                    <StatusBadge label={statusName(r.priority)} tone={r.priority} />
                  </td>
                  <td className="tabular">
                    <b>{hi ? `${r.shortage} कम` : `${r.shortage} short`}</b>
                    <small>{hi ? `${r.incoming} आ रहा है` : `${r.incoming} incoming`}</small>
                  </td>
                  <td>
                    {r.sourceName ? (
                      <>
                        <b>{r.sourceName}</b>
                        <small>
                          {r.sourceLotId} · {hi ? `${r.sourceAvailable} मुक्त` : `${r.sourceAvailable} free`}
                        </small>
                      </>
                    ) : (
                      <small className="text-warning">{t("No matching stock", "कोई उपयुक्त भंडार नहीं")}</small>
                    )}
                  </td>
                  <td className="tabular">
                    {r.distanceKm !== null
                      ? hi
                        ? `${r.distanceKm.toFixed(1)} किमी सीधी दूरी`
                        : `${r.distanceKm.toFixed(1)} km straight-line`
                      : t("Unavailable", "अनुपलब्ध")}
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
