import React from "react";
import { ArrowRight } from "lucide-react";
import {
  type State,
  demand,
  effectiveNeedPriority,
  isActiveSite,
  needState,
  sum,
} from "../../packages/shared";
import { StatusBadge } from "./Shared";

export function ShelterCoverageGrid({
  s,
  isStaff,
  onNavigate,
}: {
  s: State;
  isStaff: boolean;
  onNavigate: (key: string) => void;
}) {
  const shelters = s.sites.filter((x) => x.kind === "shelter");
  if (!shelters.length) return null;

  return (
    <div className="stack-sm">
      <div className="between">
        <h2>
          Shelter coverage <span className="count-pill">{shelters.length}</span>
        </h2>
        {isStaff && (
          <button
            type="button"
            className="ghost sm"
            onClick={() => onNavigate("shelters")}
          >
            Manage requests <ArrowRight />
          </button>
        )}
      </div>
      <div className="shelter-grid">
        {shelters.map((sh) => {
          const shNeeds = s.needs.filter(
            (n) => n.site === sh.id && needState(n) !== "cancelled",
          );
          const totalReq = sum(shNeeds, (n) => n.qty);
          const totalDel = sum(shNeeds, (n) => demand(s, n).delivered);
          const totalInc = sum(shNeeds, (n) => demand(s, n).incoming);
          const totalGap = sum(shNeeds, (n) => demand(s, n).gap);
          const topPriority = shNeeds.some(
            (n) =>
              effectiveNeedPriority(s, n) === "Critical" &&
              demand(s, n).gap > 0,
          )
            ? "Critical"
            : shNeeds.some(
                  (n) =>
                    effectiveNeedPriority(s, n) === "High" &&
                    demand(s, n).gap > 0,
                )
              ? "High"
              : !isActiveSite(sh)
                ? sh.status || "inactive"
                : totalGap === 0 && totalReq > 0
                  ? "Normal"
                  : "open";
          const delPct =
            totalReq > 0 ? Math.min(100, (100 * totalDel) / totalReq) : 0;
          const incPct =
            totalReq > 0
              ? Math.min(100 - delPct, (100 * totalInc) / totalReq)
              : 0;

          return (
            <div className="shelter-card" key={sh.id}>
              <div className="shelter-card-head">
                <b>{sh.name}</b>
                <StatusBadge
                  label={
                    topPriority === "open"
                      ? "Active"
                      : topPriority === "Normal"
                        ? "Covered"
                        : topPriority
                  }
                  tone={topPriority}
                />
              </div>
              <small>
                {sh.ward}
                {sh.occupancy != null ? ` · Occupancy ${sh.occupancy}` : ""}
              </small>
              {totalReq > 0 ? (
                <>
                  <div className="bar">
                    <i style={{ width: `${delPct}%` }} />
                    <i style={{ width: `${incPct}%` }} />
                  </div>
                  <div className="shelter-card-stats">
                    <span>{totalDel} delivered</span>
                    <span>{totalInc} incoming</span>
                    <b>{totalGap} short</b>
                  </div>
                </>
              ) : (
                <small>No active blanket requests</small>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
