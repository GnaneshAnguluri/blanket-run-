import React, { useMemo } from "react";
import { CheckCircle2, Package, Shirt, Truck } from "lucide-react";
import {
  type State,
  active,
  clean,
  isActiveLot,
  site,
  stock,
  sum,
} from "../../packages/shared";
import type { SubmitFn } from "./AdminViews";
import { NeedSummaryCard } from "./SheltersView";
import { DistributionPlanner } from "./DistributionPlanner";
import { EmptyState, MetricSummary, PhotoButton, StatusBadge, plural } from "./Shared";

export function AnalyticsView({
  s,
}: {
  s: State;
  submit?: SubmitFn;
}) {
  const runs = useMemo(() => s.claims.filter(active), [s.claims]);
  const moving = useMemo(() => runs.filter((c) => c.status !== "Reserved"), [runs]);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(s.lots, (l) => (l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(s.lots, (l) => stock(s, l).delivered);

  const deliveredClaims = useMemo(
    () => s.claims.filter((c) => c.status === "Delivered"),
    [s.claims],
  );
  const locationName = (id: string) => site(s, id)?.name || id;

  const siteSummary = useMemo(() => {
    const counts = {
      pointActive: 0,
      pointInactive: 0,
      pointArchived: 0,
      shelterActive: 0,
      shelterInactive: 0,
      shelterArchived: 0,
    };
    for (const st of s.sites) {
      const status = st.status ?? "active";
      if (st.kind === "point") {
        if (status === "active") counts.pointActive++;
        else if (status === "inactive") counts.pointInactive++;
        else counts.pointArchived++;
      } else {
        if (status === "active") counts.shelterActive++;
        else if (status === "inactive") counts.shelterInactive++;
        else counts.shelterArchived++;
      }
    }
    return counts;
  }, [s.sites]);

  const lotBreakdown = useMemo(() => {
    const res = {
      cleanLots: 0,
      cleanLeft: 0,
      washLots: 0,
      washUnits: 0,
      damagedLots: 0,
      damagedUnits: 0,
      archivedLots: 0,
      archivedUnits: 0,
    };
    for (const l of s.lots) {
      if (!isActiveLot(l)) {
        res.archivedLots++;
        res.archivedUnits += l.qty;
      } else if (clean(l)) {
        res.cleanLots++;
        res.cleanLeft += stock(s, l).left;
      } else if (l.condition === "Needs wash") {
        res.washLots++;
        res.washUnits += l.qty;
      } else {
        res.damagedLots++;
        res.damagedUnits += l.qty;
      }
    }
    return res;
  }, [s]);

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Package} label="Available" value={available} sublabel="Clean items" tone="success" />
        <MetricSummary icon={Shirt} label="Quarantined" value={held} sublabel="Awaiting wash" tone="warning" />
        <MetricSummary icon={Truck} label="In transit" value={sum(moving, (c) => c.qty)} sublabel={plural(moving.length, "run")} tone="secondary" />
        <MetricSummary icon={CheckCircle2} label="Delivered" value={delivered} sublabel="Verified items" tone="primary" />
      </div>

      <DistributionPlanner s={s} />

      <div className="grid two">
        <article>
          <h2>Site status summary</h2>
          <div className="meta-grid meta-grid-2 mt-12">
            <div><small>Points active</small><b>{siteSummary.pointActive}</b></div>
            <div><small>Points inactive / archived</small><b>{siteSummary.pointInactive} / {siteSummary.pointArchived}</b></div>
            <div><small>Shelters active</small><b>{siteSummary.shelterActive}</b></div>
            <div><small>Shelters inactive / archived</small><b>{siteSummary.shelterInactive} / {siteSummary.shelterArchived}</b></div>
          </div>
        </article>

        <article>
          <h2>Lot status breakdown</h2>
          <div className="meta-grid meta-grid-2 mt-12">
            <div><small>Active clean stock</small><b>{lotBreakdown.cleanLeft} units ({lotBreakdown.cleanLots} {lotBreakdown.cleanLots === 1 ? "lot" : "lots"})</b></div>
            <div><small>Needs wash</small><b>{lotBreakdown.washUnits} units ({lotBreakdown.washLots} {lotBreakdown.washLots === 1 ? "lot" : "lots"})</b></div>
            <div><small>Damaged</small><b>{lotBreakdown.damagedUnits} units ({lotBreakdown.damagedLots} {lotBreakdown.damagedLots === 1 ? "lot" : "lots"})</b></div>
            <div><small>Archived lots</small><b>{lotBreakdown.archivedUnits} units ({lotBreakdown.archivedLots} {lotBreakdown.archivedLots === 1 ? "lot" : "lots"})</b></div>
          </div>
        </article>
      </div>

      <article>
        <div className="panel-header">
          <h2>
            Handover records <span className="count-pill">{deliveredClaims.length}</span>
          </h2>
        </div>
        {!deliveredClaims.length ? (
          <EmptyState title="No completed handovers yet" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Volunteer</th>
                  <th>Destination</th>
                  <th>Quantity</th>
                  <th>Duration</th>
                  <th>Status</th>
                  <th>Photo</th>
                </tr>
              </thead>
              <tbody>
                {deliveredClaims.map((c) => {
                  const need = s.needs.find((n) => n.id === c.need);
                  const dest = need ? locationName(need.site) : c.need;
                  return (
                    <tr key={c.id}>
                      <td><b>{c.user}</b><small>{c.id}</small></td>
                      <td>{dest}</td>
                      <td className="tabular">{c.qty} items</td>
                      <td className="tabular">{Math.round(((c.done || c.created) - c.created) / 60000)} min</td>
                      <td><StatusBadge label="Delivered" /></td>
                      <td><PhotoButton photoKey={c.photo} title={`Delivery ${c.id}`} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <article>
        <div className="panel-header">
          <h2>Unmet needs by ward</h2>
        </div>
        <div className="shelter-grid">
          {s.sites
            .filter((x) => x.kind === "shelter")
            .map((x) => {
              const shelterNeeds = s.needs.filter((n) => n.site === x.id);
              return (
                <section className="shelter-card" key={x.id}>
                  <div className="between">
                    <b>{x.ward} · {x.name}</b>
                    <StatusBadge label={x.status ?? "active"} />
                  </div>
                  {shelterNeeds.length ? (
                    shelterNeeds.map((n) => (
                      <NeedSummaryCard key={n.id} s={s} n={n} />
                    ))
                  ) : (
                    <small>No requests logged</small>
                  )}
                </section>
              );
            })}
        </div>
      </article>
    </div>
  );
}
