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
  isActiveLot,
  site,
  stock,
  sum,
} from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { fetchWeather } from "../api";
import { useI18n } from "../i18n/context";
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
  t?: (a: string, b: string) => string;
}) {
  const { t, hi, itemName } = useI18n();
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
  const surplusTotal = sum(alerts, (c) => c.surplus);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(s.lots, (l) => (isActiveLot(l) && l.condition === "Needs wash" ? l.qty : 0));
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
                {hi
                  ? `${surplusTotal} अतिरिक्त वस्तुओं को पुनः निर्देशित करने की आवश्यकता है`
                  : `${surplusTotal} surplus ${surplusTotal === 1 ? "item" : "items"} need redirection`}
              </b>{" "}
              ({alerts.map((c) => c.user).join(", ")})
            </span>
          </div>
          {isRunner && (
            <button type="button" className="sm" onClick={() => onNavigate("route")}>
              {t("Open My route", "मेरा मार्ग खोलें")} <ArrowRight />
            </button>
          )}
        </div>
      )}

      <div className="kpis">
        <MetricSummary icon={Package} label={t("Available stock", "उपलब्ध भंडार")} value={available} sublabel={t("Clean collection centre inventory", "स्वच्छ संग्रह केंद्र भंडार")} tone="success" />
        <MetricSummary icon={Shirt} label={t("Awaiting cleaning", "धुलाई की प्रतीक्षा में")} value={held} sublabel={t("Requires washing", "धुलाई आवश्यक है")} tone="warning" />
        <MetricSummary icon={Truck} label={t("In transit", "मार्ग में")} value={sum(moving, (c) => c.qty)} sublabel={hi ? `${moving.length} सक्रिय फेरे` : plural(moving.length, "active run")} tone="secondary" />
        <MetricSummary icon={CheckCircle2} label={t("Delivered stock", "वितरित भंडार")} value={delivered} sublabel={t("Received and verified", "प्राप्त और सत्यापित")} tone="primary" />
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
            <h2>{t("Dispatch map", "वितरण मानचित्र")}</h2>
            <div className="map-legend">
              <span><i className="legend-dot hub" />{t("Collection centre", "संग्रह केंद्र")}</span>
              <span><i className="legend-dot shelter" />{t("Shelter", "आश्रय स्थल")}</span>
              <span><i className="legend-dot critical" />{t("Critical", "गंभीर")}</span>
              <span><i className="legend-dot surplus" />{t("Surplus", "अतिरिक्त")}</span>
            </div>
          </div>
          <WinterMap s={s} />
        </article>

        <article className="scroll-panel">
          <div className="panel-header">
            <h2>
              {t("Active runs", "सक्रिय फेरे")} <span className="count-pill">{runs.length}</span>
            </h2>
            {isRunner && (
              <button type="button" className="ghost sm" onClick={() => onNavigate("route")}>
                {t("My route", "मेरा मार्ग")}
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
                    <b>{c.user} · {c.qty} {l ? itemName(l.item) : t("items", "वस्तुएँ")}</b>
                    <StatusBadge label={c.status} />
                  </div>
                  <small>
                    {l ? locationName(l.site) : c.lot} -&gt; {n ? locationName(n.site) : c.need}
                  </small>
                  {!!c.surplus && (
                    <small className="text-danger">
                      {hi
                        ? `${c.surplus} अतिरिक्त वस्तुओं का पुनर्निर्देशन आवश्यक`
                        : `${c.surplus} surplus needs redirection`}
                    </small>
                  )}
                </section>
              );
            })}
            {!runs.length && <EmptyState title={t("No pickups in progress", "अभी कोई पिकअप प्रगति पर नहीं है")} />}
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
