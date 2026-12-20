import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
  Shirt,
  Truck,
} from "lucide-react";
import {
  type State,
  active,
  clean,
  matches,
  site,
  stock,
  sum,
} from "../../packages/shared";
import WinterMap from "../Map";
import type { SubmitFn } from "./AdminViews";
import { ShelterCoverageGrid } from "./ShelterCoverageGrid";
import {
  EmptyState,
  MetricSummary,
  PhotoButton,
  StatusBadge,
  plural,
  values,
} from "./Shared";

export function DashboardView({
  s,
  user,
  isRunner,
  isStaff,
  busy,
  submit,
  onNavigate,
  t,
}: {
  s: State;
  user: string;
  isRunner: boolean;
  isStaff: boolean;
  busy: boolean;
  submit: SubmitFn;
  onNavigate: (key: string) => void;
  t: (a: string, b: string) => string;
}) {
  const runs = s.claims.filter(active);
  const moving = runs.filter((c) => c.status !== "Reserved");
  const alerts = runs.filter((c) => c.surplus);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(s.lots, (l) => (l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(s.lots, (l) => stock(s, l).delivered);
  const candidates = isRunner ? matches(s, user) : [];
  const candidateLots = Array.from(new Set(candidates.map((x) => x.l)));
  const locationName = (id: string) => site(s, id)?.name || id;
  const points = s.sites.filter((x) => x.kind === "point");

  return (
    <div className="stack">
      {!!alerts.length && (
        <div className="alert-bar" role="status">
          <div className="alert-bar-copy">
            <AlertTriangle aria-hidden="true" />
            <span>
              <b>
                {sum(alerts, (c) => c.surplus)} surplus{" "}
                {sum(alerts, (c) => c.surplus) === 1 ? "item" : "items"} need
                redirection
              </b>{" "}
              ({alerts.map((c) => c.user).join(", ")})
            </span>
          </div>
          {isRunner && (
            <button
              type="button"
              className="sm"
              onClick={() => onNavigate("route")}
            >
              Open My route <ArrowRight />
            </button>
          )}
        </div>
      )}

      <div className="kpis">
        <MetricSummary
          icon={Package}
          label="Available"
          value={available}
          sublabel="Clean items"
          tone="success"
        />
        <MetricSummary
          icon={Shirt}
          label="Quarantined"
          value={held}
          sublabel="Awaiting wash"
          tone="warning"
        />
        <MetricSummary
          icon={Truck}
          label="In transit"
          value={sum(moving, (c) => c.qty)}
          sublabel={plural(moving.length, "run")}
          tone="secondary"
        />
        <MetricSummary
          icon={CheckCircle2}
          label="Delivered"
          value={delivered}
          sublabel="Verified items"
          tone="primary"
        />
      </div>

      <ShelterCoverageGrid s={s} isStaff={isStaff} onNavigate={onNavigate} />

      <div className="grid wide">
        <article className="mapbox">
          <div className="between">
            <h2>Dispatch map</h2>
            <div className="map-legend">
              <span><i className="legend-dot hub" />Hub</span>
              <span><i className="legend-dot shelter" />Shelter</span>
              <span><i className="legend-dot critical" />Critical</span>
              <span><i className="legend-dot surplus" />Surplus</span>
            </div>
          </div>
          <WinterMap s={s} />
        </article>

        <article className="scroll-panel">
          <div className="panel-header">
            <h2>
              Active runs <span className="count-pill">{runs.length}</span>
            </h2>
            {isRunner && (
              <button
                type="button"
                className="ghost sm"
                onClick={() => onNavigate("route")}
              >
                My route
              </button>
            )}
          </div>
          <div className="scroll-body">
            {runs.map((c) => {
              const l = s.lots.find((x) => x.id === c.lot);
              const n = s.needs.find((x) => x.id === c.need);
              return (
                <section className="op-item" key={c.id}>
                  <div className="between">
                    <b>
                      {c.user} · {c.qty} {l?.item || "items"}
                    </b>
                    <StatusBadge label={c.status} />
                  </div>
                  <small>
                    {l ? locationName(l.site) : c.lot} -&gt;{" "}
                    {n ? locationName(n.site) : c.need}
                  </small>
                  {!!c.surplus && (
                    <small className="text-danger">
                      {c.surplus} surplus needs redirection
                    </small>
                  )}
                </section>
              );
            })}
            {!runs.length && <EmptyState title="No pickups in progress" />}
          </div>
        </article>
      </div>

      <div className="grid two">
        <article>
          <div className="panel-header">
            <h2>
              Collection points <span className="count-pill">{points.length}</span>
            </h2>
          </div>
          {points.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Site</th>
                    <th>Status</th>
                    <th>Clean stock</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((x) => {
                    const items = s.lots
                      .filter((l) => l.site === x.id && clean(l) && stock(s, l).left)
                      .map((l) => `${stock(s, l).left} ${l.item}`);
                    return (
                      <tr key={x.id}>
                        <td>
                          <b>{x.name}</b>
                          <small>{x.ward}</small>
                        </td>
                        <td>
                          <StatusBadge label={x.status ?? "active"} />
                        </td>
                        <td>{items.join(", ") || "No clean stock"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No collection points in view" />
          )}
        </article>

        {isRunner && (
          <article>
            <div className="panel-header">
              <h2>
                Matched pickups <span className="count-pill">{candidateLots.length}</span>
              </h2>
            </div>
            {!candidateLots.length && (
              <EmptyState title="No whole bundles fit your vehicle and open requests." />
            )}
            {candidateLots.map((l) => {
              const x = stock(s, l);
              const opts = candidates.filter((m) => m.l.id === l.id);
              return (
                <section className="op-item" key={l.id}>
                  <div className="between">
                    <b>
                      {l.item} x {x.left}
                    </b>
                    <StatusBadge label={l.condition} />
                  </div>
                  <small>
                    {locationName(l.site)} · {l.size} · Warmth {l.warmth} · {l.id}
                  </small>
                  <small>
                    {x.reserved} reserved · {x.moving} moving · {x.delivered} delivered
                  </small>
                  {l.photo && (
                    <div className="row">
                      <PhotoButton photoKey={l.photo} title={`Lot ${l.id}`} />
                    </div>
                  )}
                  {opts.length > 0 && (
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = values(e.currentTarget);
                        submit("claim", { lot: l.id, need: String(f.need || "") }, e.currentTarget);
                      }}
                    >
                      <select aria-label="Destination" name="need">
                        {opts.map((m) => (
                          <option value={m.n.id} key={m.n.id}>
                            {locationName(m.n.site)} ({m.km.toFixed(1)} km)
                          </option>
                        ))}
                      </select>
                      <button className="primary" disabled={busy}>
                        {t("Claim", "आरक्षित करें")}
                      </button>
                    </form>
                  )}
                </section>
              );
            })}
          </article>
        )}
      </div>
    </div>
  );
}
