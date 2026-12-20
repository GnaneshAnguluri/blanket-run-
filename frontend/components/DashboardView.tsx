import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
  Shirt,
  Truck,
} from "lucide-react";
import {
  type Person,
  type State,
  active,
  clean,
  site,
  stock,
  sum,
} from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { fetchWeather } from "../api";
import WinterMap from "../Map";
import type { SubmitFn } from "./AdminViews";
import { AdminDashboard } from "./AdminDashboard";
import { DataQualityPanel } from "./DataQualityPanel";
import {
  PointManagerDashboard,
  ShelterStaffDashboard,
  VolunteerDashboard,
} from "./RoleDashboards";
import { ShelterDetailView } from "./ShelterDetailView";
import { ShelterPriorityQueue } from "./ShelterPriorityQueue";
import { EmptyState, MetricSummary, StatusBadge, plural } from "./Shared";

export function DashboardView({
  s,
  person,
  isRunner,
  onNavigate,
}: {
  s: State;
  person?: Person;
  user: string;
  isRunner: boolean;
  isStaff: boolean;
  busy: boolean;
  submit: SubmitFn;
  onNavigate: (key: string) => void;
  t: (a: string, b: string) => string;
}) {
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(null);
  const [weatherSummary, setWeatherSummary] = useState<OrgWeatherSummary | null>(null);

  const role = person?.role ?? "admin";
  const canReadWeather = role !== "volunteer";

  useEffect(() => {
    if (!canReadWeather) return;
    let mounted = true;
    fetchWeather()
      .then((res) => {
        if (mounted) setWeatherSummary(res.summary);
      })
      .catch(() => {
        if (mounted) setWeatherSummary(null);
      });
    return () => {
      mounted = false;
    };
  }, [canReadWeather, s.version]);

  if (selectedShelterId) {
    const wxView = weatherSummary?.shelters.find((v) => v.siteId === selectedShelterId);
    return (
      <ShelterDetailView
        s={s}
        role={role}
        siteId={selectedShelterId}
        weatherView={wxView}
        onBack={() => setSelectedShelterId(null)}
        onNavigate={onNavigate}
      />
    );
  }

  if (role === "point_manager") {
    return <PointManagerDashboard s={s} onNavigate={onNavigate} />;
  }
  if (role === "shelter_staff") {
    return (
      <ShelterStaffDashboard
        s={s}
        weatherSummary={weatherSummary}
        onSelectShelter={setSelectedShelterId}
        onNavigate={onNavigate}
      />
    );
  }
  if (role === "volunteer" && person) {
    return <VolunteerDashboard s={s} person={person} onNavigate={onNavigate} />;
  }
  if (role === "admin") {
    return (
      <AdminDashboard
        s={s}
        weatherSummary={weatherSummary}
        onNavigate={onNavigate}
      />
    );
  }

  // Coordinator operational dashboard
  const runs = s.claims.filter(active);
  const moving = runs.filter((c) => c.status !== "Reserved");
  const alerts = runs.filter((c) => c.surplus);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(s.lots, (l) => (l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(s.lots, (l) => stock(s, l).delivered);
  const locationName = (id: string) => site(s, id)?.name || id;

  return (
    <div className="stack">
      {!!alerts.length && (
        <div className="alert-bar" role="status">
          <div className="alert-bar-copy">
            <AlertTriangle aria-hidden="true" />
            <span>
              <b>
                {sum(alerts, (c) => c.surplus)} surplus{" "}
                {sum(alerts, (c) => c.surplus) === 1 ? "item" : "items"} need redirection
              </b>{" "}
              ({alerts.map((c) => c.user).join(", ")})
            </span>
          </div>
          {isRunner && (
            <button type="button" className="sm" onClick={() => onNavigate("route")}>
              Open My route <ArrowRight />
            </button>
          )}
        </div>
      )}

      <div className="kpis">
        <MetricSummary icon={Package} label="Available stock" value={available} sublabel="Clean hub inventory" tone="success" />
        <MetricSummary icon={Shirt} label="Awaiting cleaning" value={held} sublabel="Requires washing" tone="warning" />
        <MetricSummary icon={Truck} label="In transit" value={sum(moving, (c) => c.qty)} sublabel={plural(moving.length, "active run")} tone="secondary" />
        <MetricSummary icon={CheckCircle2} label="Delivered stock" value={delivered} sublabel="Received and verified" tone="primary" />
      </div>

      <ShelterPriorityQueue
        s={s}
        weatherSummary={weatherSummary}
        onSelectShelter={setSelectedShelterId}
        onPlanSupply={() => onNavigate("distribution")}
        onViewWeather={() => onNavigate("weather")}
      />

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
              <button type="button" className="ghost sm" onClick={() => onNavigate("route")}>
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
                    <b>{c.user} · {c.qty} {l?.item || "items"}</b>
                    <StatusBadge label={c.status} />
                  </div>
                  <small>
                    {l ? locationName(l.site) : c.lot} -&gt; {n ? locationName(n.site) : c.need}
                  </small>
                  {!!c.surplus && (
                    <small className="text-danger">{c.surplus} surplus needs redirection</small>
                  )}
                </section>
              );
            })}
            {!runs.length && <EmptyState title="No pickups in progress" />}
          </div>
        </article>
      </div>

      <DataQualityPanel
        s={s}
        weatherSummary={weatherSummary}
        onNavigate={onNavigate}
        role="coordinator"
      />
    </div>
  );
}
