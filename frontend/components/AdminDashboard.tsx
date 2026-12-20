import React from "react";
import {
  Activity,
  Building2,
  ClipboardList,
  CloudSnow,
  Package,
  ShieldCheck,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";
import {
  type State,
  active,
  clean,
  isActiveSite,
  needState,
  stock,
  sum,
} from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { DataQualityPanel } from "./DataQualityPanel";
import { EmptyState, MetricSummary, StatusBadge, formatDateTime, plural } from "./Shared";
import { fmtClock } from "./weather/WeatherBadge";

export function AdminDashboard({
  s,
  weatherSummary,
  onNavigate,
}: {
  s: State;
  weatherSummary: OrgWeatherSummary | null;
  onNavigate: (key: string) => void;
}) {
  const activeShelters = s.sites.filter((x) => x.kind === "shelter" && isActiveSite(x));
  const activePoints = s.sites.filter((x) => x.kind === "point" && isActiveSite(x));
  const availableStock = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const reservedStock = sum(s.lots, (l) => stock(s, l).reserved);
  const openRequests = s.needs.filter((n) => needState(n) === "open");
  const activeClaims = s.claims.filter(active);
  const stats = weatherSummary?.stats;
  const recentEvents = s.events.slice(0, 6);
  const activeUsers = s.users.filter((u) => u.status === "active").length;
  const pendingInvites = (s.invitations ?? []).filter((i) => i.status === "pending").length;

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary
          icon={Building2}
          label="Active shelters"
          value={activeShelters.length}
          sublabel={plural(activePoints.length, "active collection point")}
          tone="primary"
        />
        <MetricSummary
          icon={Package}
          label="Available stock"
          value={availableStock}
          sublabel="Unallocated clean hub stock"
          tone="success"
        />
        <MetricSummary
          icon={Warehouse}
          label="Reserved stock"
          value={reservedStock}
          sublabel="Allocated to active claims"
          tone="warning"
        />
        <MetricSummary
          icon={ClipboardList}
          label="Open requests"
          value={openRequests.length}
          sublabel={plural(activeClaims.length, "active claim")}
          tone="secondary"
        />
      </div>

      <div className="grid two">
        <article className="stack-sm">
          <div className="between">
            <h2>
              <CloudSnow aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
              Organization forecast status
            </h2>
            <button type="button" className="sm" onClick={() => onNavigate("weather")}>
              Configure weather
            </button>
          </div>
          {stats ? (
            <>
              <div className="meta-grid">
                <div>
                  <small>Updated forecasts</small>
                  <b className="tabular">{stats.fresh} / {stats.total}</b>
                </div>
                <div>
                  <small>Outdated</small>
                  <b className="tabular">{stats.stale}</b>
                </div>
                <div>
                  <small>Unavailable / invalid</small>
                  <b className="tabular">{stats.unavailable + stats.invalid}</b>
                </div>
                <div>
                  <small>Critical / High risk</small>
                  <b className={`tabular${stats.criticalCount > 0 ? " text-danger" : ""}`}>
                    {stats.criticalCount} / {stats.highCount}
                  </b>
                </div>
              </div>
              <small>
                Last successful update: {fmtClock(stats.lastRefreshAt)}
              </small>
            </>
          ) : (
            <EmptyState
              title="Weather status unavailable"
              description="Open Weather intelligence to load or initiate a forecast update."
            />
          )}
        </article>

        <article className="stack-sm">
          <div className="between">
            <h2>
              <ShieldCheck aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
              Administration overview
            </h2>
            <button type="button" className="sm" onClick={() => onNavigate("users")}>
              Manage users
            </button>
          </div>
          <div className="meta-grid">
            <div>
              <small>Active accounts</small>
              <b className="tabular">{activeUsers}</b>
            </div>
            <div>
              <small>Pending invitations</small>
              <b className={`tabular${pendingInvites > 0 ? " text-warning" : ""}`}>
                {pendingInvites}
              </b>
            </div>
            <div>
              <small>Active claims</small>
              <b className="tabular">{activeClaims.length}</b>
            </div>
            <div>
              <small>Audit records</small>
              <b className="tabular">{s.events.length}</b>
            </div>
          </div>
          <div className="row mt-4">
            <button type="button" className="sm" onClick={() => onNavigate("sites")}>
              <Building2 /> Manage sites
            </button>
            <button type="button" className="sm" onClick={() => onNavigate("audit")}>
              <Activity /> View audit log
            </button>
            <button type="button" className="sm ghost" onClick={() => onNavigate("analytics")}>
              <Truck /> Reports
            </button>
            <button type="button" className="sm ghost" onClick={() => onNavigate("users")}>
              <Users /> Invitations
            </button>
          </div>
        </article>
      </div>

      <DataQualityPanel
        s={s}
        weatherSummary={weatherSummary}
        onNavigate={onNavigate}
        role="admin"
      />

      <article className="stack-sm">
        <div className="between">
          <h2>
            Recent system activity <span className="count-pill">{recentEvents.length}</span>
          </h2>
          <button type="button" className="ghost sm" onClick={() => onNavigate("audit")}>
            Open audit log
          </button>
        </div>
        {recentEvents.length === 0 ? (
          <EmptyState title="No recent activity recorded" />
        ) : (
          <div className="stack-sm">
            {recentEvents.map((ev) => (
              <div className="op-item" key={ev.id}>
                <div className="between">
                  <div className="row">
                    <b>{(ev.op ?? "event").replace(/_/g, " ")}</b>
                    <StatusBadge label={ev.category === "security" ? "High" : "Normal"} />
                  </div>
                  <small className="tabular">{formatDateTime(ev.time)}</small>
                </div>
                <small>{ev.user} · {ev.detail}</small>
              </div>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}
