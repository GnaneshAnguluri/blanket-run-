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
import { useI18n } from "../i18n/context";
import { DataQualityPanel } from "./DataQualityPanel";
import { EmptyState, MetricSummary, StatusBadge, plural } from "./Shared";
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
  const { t, hi, formatLocaleDate } = useI18n();
  const sites = s.sites ?? [];
  const lots = s.lots ?? [];
  const needs = s.needs ?? [];
  const claims = s.claims ?? [];
  const users = s.users ?? [];
  const events = s.events ?? [];
  const invitations = s.invitations ?? [];
  const activeShelters = sites.filter((x) => x.kind === "shelter" && isActiveSite(x));
  const activePoints = sites.filter((x) => x.kind === "point" && isActiveSite(x));
  const availableStock = sum(lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const reservedStock = sum(lots, (l) => stock(s, l).reserved);
  const openRequests = needs.filter((n) => needState(n) === "open");
  const activeClaims = claims.filter(active);
  const stats = weatherSummary?.stats;
  const recentEvents = events.slice(0, 6);
  const activeUsers = users.filter((u) => u.status === "active").length;
  const pendingInvites = invitations.filter((i) => i.status === "pending").length;

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary
          icon={Building2}
          label={t("Active shelters", "सक्रिय आश्रय स्थल")}
          value={activeShelters.length}
          sublabel={hi ? `${activePoints.length} सक्रिय संग्रह केंद्र` : plural(activePoints.length, "active collection centre")}
          tone="primary"
        />
        <MetricSummary
          icon={Package}
          label={t("Available stock", "उपलब्ध भंडार")}
          value={availableStock}
          sublabel={t("Unallocated clean hub stock", "संग्रह केंद्र का अनारक्षित स्वच्छ भंडार")}
          tone="success"
        />
        <MetricSummary
          icon={Warehouse}
          label={t("Reserved stock", "आरक्षित भंडार")}
          value={reservedStock}
          sublabel={t("Allocated to active claims", "सक्रिय दावों के लिए आरक्षित")}
          tone="warning"
        />
        <MetricSummary
          icon={ClipboardList}
          label={t("Open requests", "खुले अनुरोध")}
          value={openRequests.length}
          sublabel={hi ? `${activeClaims.length} सक्रिय दावे` : plural(activeClaims.length, "active claim")}
          tone="secondary"
        />
      </div>

      <div className="grid two">
        <article className="stack-sm">
          <div className="between">
            <h2>
              <CloudSnow aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
              {t("Organization forecast status", "संगठन मौसम पूर्वानुमान स्थिति")}
            </h2>
            <button type="button" className="sm" onClick={() => onNavigate("weather")}>
              {t("Configure weather", "मौसम सेटिंग")}
            </button>
          </div>
          {stats ? (
            <>
              <div className="meta-grid">
                <div>
                  <small>{t("Updated forecasts", "अद्यतन पूर्वानुमान")}</small>
                  <b className="tabular">{stats.fresh} / {stats.total}</b>
                </div>
                <div>
                  <small>{t("Outdated", "पुराना")}</small>
                  <b className="tabular">{stats.stale}</b>
                </div>
                <div>
                  <small>{t("Unavailable / invalid", "अनुपलब्ध / अमान्य")}</small>
                  <b className="tabular">{stats.unavailable + stats.invalid}</b>
                </div>
                <div>
                  <small>{t("Critical / High risk", "गंभीर / उच्च जोखिम")}</small>
                  <b className={`tabular${stats.criticalCount > 0 ? " text-danger" : ""}`}>
                    {stats.criticalCount} / {stats.highCount}
                  </b>
                </div>
              </div>
              <small>
                {t("Last successful update", "अंतिम सफल अद्यतन")}: {fmtClock(stats.lastRefreshAt)}
              </small>
            </>
          ) : (
            <EmptyState
              title={t("Weather status unavailable", "मौसम स्थिति अनुपलब्ध")}
              description={t(
                "Open Weather intelligence to load or initiate a forecast update.",
                "पूर्वानुमान लोड करने या अद्यतन शुरू करने के लिए मौसम पृष्ठ खोलें।",
              )}
            />
          )}
        </article>

        <article className="stack-sm">
          <div className="between">
            <h2>
              <ShieldCheck aria-hidden="true" style={{ verticalAlign: "middle", marginRight: 6 }} />
              {t("Administration overview", "प्रशासन अवलोकन")}
            </h2>
            <button type="button" className="sm" onClick={() => onNavigate("users")}>
              {t("Manage users", "उपयोगकर्ता प्रबंधन")}
            </button>
          </div>
          <div className="meta-grid">
            <div>
              <small>{t("Active accounts", "सक्रिय खाते")}</small>
              <b className="tabular">{activeUsers}</b>
            </div>
            <div>
              <small>{t("Pending invitations", "लंबित आमंत्रण")}</small>
              <b className={`tabular${pendingInvites > 0 ? " text-warning" : ""}`}>
                {pendingInvites}
              </b>
            </div>
            <div>
              <small>{t("Active claims", "सक्रिय दावे")}</small>
              <b className="tabular">{activeClaims.length}</b>
            </div>
            <div>
              <small>{t("Audit records", "ऑडिट रिकॉर्ड")}</small>
              <b className="tabular">{events.length}</b>
            </div>
          </div>
          <div className="row mt-4">
            <button type="button" className="sm" onClick={() => onNavigate("sites")}>
              <Building2 /> {t("Manage sites", "स्थल प्रबंधन")}
            </button>
            <button type="button" className="sm" onClick={() => onNavigate("audit")}>
              <Activity /> {t("View audit log", "ऑडिट लॉग देखें")}
            </button>
            <button type="button" className="sm ghost" onClick={() => onNavigate("analytics")}>
              <Truck /> {t("Reports", "रिपोर्ट")}
            </button>
            <button type="button" className="sm ghost" onClick={() => onNavigate("users")}>
              <Users /> {t("Invitations", "आमंत्रण")}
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
            {t("Recent system activity", "हाल की सिस्टम गतिविधियाँ")}{" "}
            <span className="count-pill">{recentEvents.length}</span>
          </h2>
          <button type="button" className="ghost sm" onClick={() => onNavigate("audit")}>
            {t("Open audit log", "ऑडिट लॉग खोलें")}
          </button>
        </div>
        {recentEvents.length === 0 ? (
          <EmptyState title={t("No recent activity recorded", "हाल की कोई गतिविधि दर्ज नहीं है")} />
        ) : (
          <div className="stack-sm">
            {recentEvents.map((ev) => (
              <div className="op-item" key={ev.id}>
                <div className="between">
                  <div className="row">
                    <b>{(ev.op ?? "event").replace(/_/g, " ")}</b>
                    <StatusBadge label={ev.category === "security" ? "High" : "Normal"} />
                  </div>
                  <small className="tabular">
                    {formatLocaleDate(ev.time, {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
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
