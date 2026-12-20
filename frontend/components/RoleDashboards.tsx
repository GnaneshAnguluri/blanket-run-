import React from "react";
import { ArrowRight, CheckCircle2, ClipboardList, Package, Shirt, Truck } from "lucide-react";
import {
  type Person,
  type State,
  active,
  clean,
  demand,
  isActiveLot,
  needState,
  site,
  stock,
  sum,
} from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import {
  ShelterPriorityCard,
  computeShelterPriorityData,
} from "./ShelterPriorityCard";
import { EmptyState, MetricSummary, StatusBadge } from "./Shared";

export function PointManagerDashboard({
  s,
  onNavigate,
}: {
  s: State;
  onNavigate: (key: string) => void;
}) {
  const usable = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const reserved = sum(s.lots, (l) => (isActiveLot(l) ? stock(s, l).reserved : 0));
  const needsWash = sum(s.lots, (l) =>
    isActiveLot(l) && l.condition === "Needs wash" ? l.qty : 0,
  );
  const damaged = sum(s.lots, (l) =>
    isActiveLot(l) && l.condition === "Damaged" ? l.qty : 0,
  );
  const points = s.sites.filter((x) => x.kind === "point");

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Package} label="Available stock" value={usable} sublabel="Unallocated clean stock" tone="success" />
        <MetricSummary icon={Truck} label="Reserved stock" value={reserved} sublabel="Assigned to claims" tone="secondary" />
        <MetricSummary icon={Shirt} label="Awaiting cleaning" value={needsWash} sublabel="Requires washing" tone="warning" />
        <MetricSummary icon={CheckCircle2} label="Damaged stock" value={damaged} sublabel="Unusable" tone="critical" />
      </div>

      <article>
        <div className="panel-header">
          <h2>Assigned collection points <span className="count-pill">{points.length}</span></h2>
          <button type="button" className="primary sm" onClick={() => onNavigate("intake")}>
            Manage intake <ArrowRight />
          </button>
        </div>
        {!points.length ? (
          <EmptyState title="No collection points assigned" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Collection point</th><th>Status</th><th>Available stock</th><th>Awaiting cleaning</th></tr>
              </thead>
              <tbody>
                {points.map((pt) => {
                  const ptLots = s.lots.filter((l) => l.site === pt.id && isActiveLot(l));
                  const ptClean = sum(ptLots, (l) => (clean(l) ? stock(s, l).left : 0));
                  const ptWash = sum(ptLots, (l) => (l.condition === "Needs wash" ? l.qty : 0));
                  return (
                    <tr key={pt.id}>
                      <td><b>{pt.name}</b><small>{pt.ward}</small></td>
                      <td><StatusBadge label={pt.status ?? "active"} /></td>
                      <td className="tabular">{ptClean}</td>
                      <td className="tabular">{ptWash}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}

export function ShelterStaffDashboard({
  s,
  weatherSummary,
  onSelectShelter,
  onNavigate,
}: {
  s: State;
  weatherSummary: OrgWeatherSummary | null;
  onSelectShelter: (siteId: string) => void;
  onNavigate: (key: string) => void;
}) {
  const shelters = s.sites.filter((x) => x.kind === "shelter");
  const wxMap = new Map((weatherSummary?.shelters ?? []).map((v) => [v.siteId, v]));

  return (
    <div className="stack">
      <div className="between">
        <h2>My shelter overview</h2>
        <button type="button" className="primary sm" onClick={() => onNavigate("shelters")}>
          Manage requests <ArrowRight />
        </button>
      </div>

      {!shelters.length ? (
        <EmptyState title="No shelters assigned to your account" />
      ) : (
        <div className="grid two">
          {shelters.map((sh) => {
            const data = computeShelterPriorityData(sh, s, wxMap.get(sh.id));
            return (
              <ShelterPriorityCard
                key={sh.id}
                data={data}
                onViewShelter={onSelectShelter}
                onViewWeather={() => onNavigate("weather")}
              />
            );
          })}
        </div>
      )}

      <article className="stack-sm">
        <div className="between">
          <h3><ClipboardList aria-hidden="true" /> Shift handover summary</h3>
          <small>Live values from current requests</small>
        </div>
        {shelters.map((sh) => {
          const open = s.needs.filter((n) => n.site === sh.id && needState(n) !== "cancelled");
          const incoming = sum(open, (n) => demand(s, n).incoming);
          const gap = sum(open, (n) => demand(s, n).gap);
          return (
            <div className="op-item" key={`handover-${sh.id}`}>
              <div className="between">
                <b>{sh.name}</b>
                <small>Occupancy: {sh.occupancy != null ? sh.occupancy : "Not set"}</small>
              </div>
              <small className="tabular">
                {open.length} open request{open.length === 1 ? "" : "s"} · {incoming} incoming · {gap} short
              </small>
            </div>
          );
        })}
      </article>
    </div>
  );
}

export function VolunteerDashboard({
  s,
  person,
  onNavigate,
}: {
  s: State;
  person: Person;
  onNavigate: (key: string) => void;
}) {
  const mine = s.claims.filter((c) => active(c) && c.user === person.id);
  const completed = s.claims.filter((c) => c.status === "Delivered" && c.user === person.id);
  const locationName = (id: string) => site(s, id)?.name || id;

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Truck} label="Active tasks" value={mine.length} sublabel="Assigned to you" tone="primary" />
        <MetricSummary icon={CheckCircle2} label="Completed" value={completed.length} sublabel="Verified deliveries" tone="success" />
      </div>

      <article>
        <div className="panel-header">
          <h2>My active tasks</h2>
          <button type="button" className="primary sm" onClick={() => onNavigate("route")}>
            Open My route <ArrowRight />
          </button>
        </div>
        {!mine.length ? (
          <EmptyState
            title="No active delivery tasks"
            description="Open My route to pick up an eligible bundle."
            action={
              <button type="button" className="primary sm" onClick={() => onNavigate("route")}>
                Browse matched pickups
              </button>
            }
          />
        ) : (
          <div className="stack-sm">
            {mine.map((c) => {
              const l = s.lots.find((x) => x.id === c.lot);
              const n = s.needs.find((x) => x.id === c.need);
              return (
                <div className="op-item" key={c.id}>
                  <div className="between">
                    <b>{c.qty} {l?.item || "items"}</b>
                    <StatusBadge label={c.status} />
                  </div>
                  <small>
                    {l ? locationName(l.site) : c.lot} -&gt; {n ? locationName(n.site) : c.need}
                  </small>
                </div>
              );
            })}
          </div>
        )}
      </article>
    </div>
  );
}
