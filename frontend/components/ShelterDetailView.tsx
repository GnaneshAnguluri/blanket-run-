import React, { useMemo, useState } from "react";
import { ArrowLeft, MapPin } from "lucide-react";
import {
  type PrincipalRole,
  type State,
  clean,
  demand,
  distance,
  isActiveSite,
  stock,
} from "../../packages/shared";
import type { ShelterWeatherView } from "../../packages/weather-types";
import { computeShelterPriorityData } from "./ShelterPriorityCard";
import { ShelterWeatherPanel } from "./weather/ShelterWeatherPanel";
import { EmptyState, HistoryList, StatusBadge, formatDateTime } from "./Shared";

type DetailTab =
  | "overview"
  | "weather"
  | "inventory"
  | "requests"
  | "distribution"
  | "occupancy"
  | "audit";

const DETAIL_TABS: ReadonlyArray<[DetailTab, string]> = [
  ["overview", "Overview"],
  ["weather", "Weather"],
  ["inventory", "Inventory"],
  ["requests", "Requests & claims"],
  ["distribution", "Distribution"],
  ["occupancy", "Occupancy & info"],
  ["audit", "Activity & audit"],
];

export function ShelterDetailView({
  s,
  role,
  siteId,
  weatherView,
  onBack,
  onNavigate,
}: {
  s: State;
  role?: PrincipalRole;
  siteId: string;
  weatherView?: ShelterWeatherView;
  onBack: () => void;
  onNavigate: (key: string) => void;
}) {
  const canPlanSupply = role === "admin" || role === "coordinator";
  const canEditSite = role === "admin" || role === "coordinator";
  const [tab, setTab] = useState<DetailTab>("overview");
  const sh = s.sites.find((x) => x.id === siteId);
  if (!sh) {
    return (
      <EmptyState
        title="Shelter not found"
        action={<button type="button" onClick={onBack}>Back to queue</button>}
      />
    );
  }

  const data = computeShelterPriorityData(sh, s, weatherView);
  const shelterClaims = useMemo(() => {
    const needIds = new Set(s.needs.filter((n) => n.site === sh.id).map((n) => n.id));
    return s.claims.filter((c) => needIds.has(c.need));
  }, [s.needs, s.claims, sh.id]);

  const nearbyPoints = useMemo(() => {
    const valid = Number.isFinite(sh.lat) && Number.isFinite(sh.lng);
    return s.sites
      .filter((x) => x.kind === "point" && isActiveSite(x))
      .map((pt) => {
        const lots = s.lots.filter((l) => l.site === pt.id && clean(l) && stock(s, l).left > 0);
        const totalFree = lots.reduce((n, l) => n + stock(s, l).left, 0);
        const dist =
          valid && Number.isFinite(pt.lat) && Number.isFinite(pt.lng)
            ? distance(pt, sh)
            : null;
        return { pt, lots, totalFree, dist };
      })
      .sort((a, b) => (a.dist ?? 9999) - (b.dist ?? 9999));
  }, [s.sites, s.lots, sh]);

  return (
    <div className="stack">
      <article className="stack-sm">
        <div className="between">
          <div className="row">
            <button type="button" className="sm ghost" onClick={onBack}>
              <ArrowLeft /> Back
            </button>
            <div>
              <h2>{sh.name}</h2>
              <small className="row" style={{ gap: 4 }}>
                <MapPin aria-hidden="true" /> {sh.ward} · ID {sh.id} ·{" "}
                <StatusBadge label={sh.status ?? "active"} />
              </small>
            </div>
          </div>
          <div className="row">
            <button type="button" className="sm" onClick={() => onNavigate("shelters")}>
              Post request
            </button>
            {canPlanSupply && (
              <button type="button" className="sm" onClick={() => onNavigate("analytics")}>
                Prepare supply proposal
              </button>
            )}
            {canEditSite && (
              <button type="button" className="sm" onClick={() => onNavigate("sites")}>
                Update shelter information
              </button>
            )}
          </div>
        </div>

        <div className="kpis mt-8">
          <div className="metric-card">
            <span className="metric-head">Priority</span>
            <div className="metric-value">
              <StatusBadge label={data.topNeedPriority !== "None" ? data.topNeedPriority : "Active"} />
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">Weather risk</span>
            <div className="metric-value">
              <StatusBadge label={weatherView?.risk.level ?? "Unknown"} />
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">Occupancy</span>
            <div className="metric-value">
              <strong className="tabular">{sh.occupancy != null ? sh.occupancy : "—"}</strong>
              <small>{sh.occupancy != null ? "recorded" : "not recorded"}</small>
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">Shortage</span>
            <div className="metric-value">
              <strong className={`tabular${data.shortage > 0 ? " text-danger" : " text-success"}`}>
                {data.shortage}
              </strong>
              <small>items</small>
            </div>
          </div>
        </div>

        <div className="tabs mt-8" role="tablist" aria-label="Shelter detail sections">
          {DETAIL_TABS.map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? "tab active" : "tab"}
              onClick={() => setTab(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </article>

      {tab === "overview" && (
        <div className="grid two">
          <article className="stack-sm">
            <h3>Demand &amp; coverage summary</h3>
            <div className="meta-grid">
              <div><small>Estimated demand</small><b>{data.totalDemand}</b></div>
              <div><small>Delivered / received stock</small><b>{data.delivered}</b></div>
              <div><small>Reserved stock</small><b>{data.reserved}</b></div>
              <div><small>In transit / incoming</small><b>{data.incoming}</b></div>
              <div><small>Active runs</small><b>{data.activeRunCount}</b></div>
              <div><small>Supply coverage</small><b>{data.coveragePct != null ? `${data.coveragePct}%` : "—"}</b></div>
            </div>
          </article>
          <article className="stack-sm">
            <h3>Nearby collection points</h3>
            {nearbyPoints.length === 0 ? (
              <EmptyState title="No active collection points" />
            ) : (
              nearbyPoints.slice(0, 4).map(({ pt, totalFree, dist }) => (
                <div className="op-item" key={pt.id}>
                  <div className="between">
                    <b>{pt.name}</b>
                    <small className="tabular">{dist !== null ? `${dist.toFixed(1)} km` : "Distance unavailable"}</small>
                  </div>
                  <small>{pt.ward} · {totalFree} unallocated clean items</small>
                </div>
              ))
            )}
          </article>
        </div>
      )}

      {tab === "weather" && (
        weatherView ? (
          <ShelterWeatherPanel view={weatherView} />
        ) : (
          <EmptyState
            title="Weather details unavailable"
            description="Open the Weather page or refresh forecasts to load shelter-specific Open-Meteo data."
            action={<button type="button" onClick={() => onNavigate("weather")}>Open Weather</button>}
          />
        )
      )}

      {tab === "inventory" && (
        <article>
          <h3>Shelter supply pipeline (separate from hub stock)</h3>
          {data.openNeeds.length === 0 ? (
            <div className="mt-8"><EmptyState title="No open item requests for this shelter" /></div>
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead>
                  <tr><th>Item</th><th>Size / Warmth</th><th>Requested</th><th>Delivered</th><th>Reserved</th><th>Incoming</th><th>Shortage</th></tr>
                </thead>
                <tbody>
                  {data.openNeeds.map((n) => {
                    const d = demand(s, n);
                    return (
                      <tr key={n.id}>
                        <td><b>{n.item}</b><small>{n.id}</small></td>
                        <td>{n.size} / {n.warmth}+</td>
                        <td className="tabular">{n.qty}</td>
                        <td className="tabular">{d.delivered}</td>
                        <td className="tabular">{d.reserved}</td>
                        <td className="tabular">{d.incoming}</td>
                        <td className="tabular"><b>{d.gap}</b></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}

      {tab === "requests" && (
        <article>
          <h3>Requests &amp; claims ({shelterClaims.length} claims)</h3>
          {shelterClaims.length === 0 ? (
            <div className="mt-8"><EmptyState title="No claims linked to this shelter yet" /></div>
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead>
                  <tr><th>Claim ID</th><th>Volunteer</th><th>Qty</th><th>Status</th><th>Updated</th></tr>
                </thead>
                <tbody>
                  {shelterClaims.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.id}</b></td>
                      <td>{c.user}</td>
                      <td className="tabular">{c.qty}</td>
                      <td><StatusBadge label={c.status} /></td>
                      <td className="tabular"><small>{formatDateTime(c.done ?? c.created)}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}

      {tab === "distribution" && (
        <article>
          <h3>Nearby collection-point stock</h3>
          <div className="table-wrap mt-12">
            <table>
              <thead>
                <tr><th>Collection point</th><th>Ward</th><th>Distance</th><th>Available stock</th><th>Items</th></tr>
              </thead>
              <tbody>
                {nearbyPoints.map(({ pt, lots, totalFree, dist }) => {
                  const byItem = new Map<string, number>();
                  for (const l of lots) byItem.set(l.item, (byItem.get(l.item) ?? 0) + stock(s, l).left);
                  const breakdown = [...byItem.entries()].map(([k, v]) => `${v} ${k}`).join(", ");
                  return (
                    <tr key={pt.id}>
                      <td><b>{pt.name}</b></td>
                      <td>{pt.ward}</td>
                      <td className="tabular">{dist !== null ? `${dist.toFixed(1)} km` : "Unavailable"}</td>
                      <td className="tabular">{totalFree}</td>
                      <td><small>{breakdown || "None"}</small></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <small className="mt-8">Stock shown is unallocated hub inventory and is not reserved for this shelter.</small>
        </article>
      )}

      {tab === "occupancy" && (
        <article className="stack-sm">
          <h3>Occupancy &amp; shelter information</h3>
          <div className="meta-grid">
            <div><small>Occupancy</small><b>{sh.occupancy != null ? sh.occupancy : "Not recorded"}</b></div>
            <div><small>Coordinates</small><b className="tabular">{Number.isFinite(sh.lat) && Number.isFinite(sh.lng) ? `${sh.lat.toFixed(4)}, ${sh.lng.toFixed(4)}` : "Missing"}</b></div>
            <div><small>Address</small><b>{sh.address || "Not provided"}</b></div>
            <div><small>Contact</small><b>{sh.contact || "Not provided"}</b></div>
          </div>
          {canEditSite && (
            <button type="button" className="sm" style={{ alignSelf: "flex-start" }} onClick={() => onNavigate("sites")}>
              Update shelter information
            </button>
          )}
        </article>
      )}

      {tab === "audit" && (
        <article>
          <h3>Activity &amp; audit timeline</h3>
          <div className="mt-12">
            <HistoryList entries={sh.history} />
          </div>
        </article>
      )}
    </div>
  );
}
