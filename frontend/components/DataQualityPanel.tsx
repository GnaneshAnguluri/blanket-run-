import React, { useMemo } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { type PrincipalRole, type State, active, isActiveLot } from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { StatusBadge } from "./Shared";
import { weatherStatusDescription } from "./ui/labels";

type QualityIssue = {
  id: string;
  entity: string;
  problem: string;
  severity: "Critical" | "High" | "Normal";
  actionLabel: string;
  route: string;
};

/**
 * Computes real data-quality and operational alert checks from live state
 * and weather summary. Never invents records or marks missing data as zero.
 */
export function DataQualityPanel({
  s,
  weatherSummary,
  onNavigate,
  role,
}: {
  s: State;
  weatherSummary: OrgWeatherSummary | null;
  onNavigate: (key: string) => void;
  role?: PrincipalRole;
}) {
  const canOpenSites = role === "admin" || role === "coordinator";
  const canOpenRoute = role === "admin" || role === "coordinator" || role === "volunteer";
  const canOpenIntake = role === "admin" || role === "coordinator" || role === "point_manager";

  const issues = useMemo<QualityIssue[]>(() => {
    const out: QualityIssue[] = [];
    for (const st of s.sites) {
      if (!Number.isFinite(st.lat) || !Number.isFinite(st.lng)) {
        out.push({
          id: `coords-${st.id}`,
          entity: st.name,
          problem: "Missing or invalid coordinates.",
          severity: "Critical",
          actionLabel: canOpenSites ? "Update site" : "",
          route: "sites",
        });
      }
      if (st.kind === "shelter" && st.occupancy == null) {
        out.push({
          id: `occ-${st.id}`,
          entity: st.name,
          problem: "Shelter occupancy has not been recorded.",
          severity: "High",
          actionLabel: canOpenSites ? "Record occupancy" : "",
          route: "sites",
        });
      }
    }

    for (const v of weatherSummary?.shelters ?? []) {
      if (v.weather.freshness !== "fresh") {
        out.push({
          id: `wx-${v.siteId}`,
          entity: v.siteName,
          problem: weatherStatusDescription(
            v.weather.freshness,
            v.weather.providerStatus,
          ),
          severity: v.weather.freshness === "invalid" ? "Critical" : "High",
          actionLabel: "Open Weather",
          route: "weather",
        });
      }
    }

    const washCount = s.lots.filter(
      (l) => isActiveLot(l) && l.condition === "Needs wash",
    ).length;
    if (washCount > 0) {
      out.push({
        id: "lots-wash",
        entity: `${washCount} ${washCount === 1 ? "lot" : "lots"}`,
        problem: "Stock awaiting cleaning before dispatch.",
        severity: "Normal",
        actionLabel: canOpenIntake ? "Review Intake" : "",
        route: "intake",
      });
    }

    const surplusClaims = s.claims.filter((c) => active(c) && c.surplus > 0);
    if (surplusClaims.length > 0) {
      out.push({
        id: "claims-surplus",
        entity: `${surplusClaims.length} ${surplusClaims.length === 1 ? "run" : "runs"}`,
        problem: "Surplus items require redirection.",
        severity: "Critical",
        actionLabel: canOpenRoute ? "Open route" : "",
        route: "route",
      });
    }

    return out;
  }, [s, weatherSummary, canOpenSites, canOpenRoute, canOpenIntake]);

  return (
    <article className="stack-sm">
      <div className="between">
        <h2>
          Data quality &amp; alert centre{" "}
          <span className="count-pill">{issues.length}</span>
        </h2>
      </div>
      {issues.length === 0 ? (
        <div className="notice row">
          <CheckCircle2 aria-hidden="true" />
          <span>No data quality warnings or urgent alerts detected.</span>
        </div>
      ) : (
        <div className="stack-sm">
          {issues.slice(0, 8).map((item) => (
            <div className="op-item" key={item.id}>
              <div className="between">
                <div className="row">
                  <AlertTriangle aria-hidden="true" style={{ color: "var(--warning)" }} />
                  <b>{item.entity}</b>
                  <StatusBadge label={item.severity} />
                </div>
                {item.actionLabel && (
                  <button
                    type="button"
                    className="sm"
                    onClick={() => onNavigate(item.route)}
                  >
                    {item.actionLabel}
                  </button>
                )}
              </div>
              <small>{item.problem}</small>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
