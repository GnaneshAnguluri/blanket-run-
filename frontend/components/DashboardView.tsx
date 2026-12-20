import React, { useState } from "react";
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
import { useWeatherContext } from "./weather/weatherContext";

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
  const { summary: weatherSummary, error: weatherError, reload: reloadWeather } = useWeatherContext();

  const role = person?.role;
  if (!role) {
    return (
      <EmptyState
        title={t("Role unavailable", "भूमिका अनुपलब्ध")}
        description={t(
          "Your account role could not be verified. Please sign in again.",
          "आपके खाते की भूमिका सत्यापित नहीं हो सकी। कृपया पुनः साइन इन करें।",
        )}
      />
    );
  }

  const canReadWeather = role !== "volunteer";
  const weatherBanner =
    canReadWeather && weatherError ? (
      <div className="warning between" role="alert">
        <span>{weatherError}</span>
        <button type="button" className="sm" onClick={() => void reloadWeather()}>
          {t("Retry weather", "मौसम पुनः लोड करें")}
        </button>
      </div>
    ) : null;

  if (selectedShelterId) {
    const wxView = (weatherSummary?.shelters ?? []).find((v) => v.siteId === selectedShelterId);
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
      <div className="stack">
        {weatherBanner}
        <ShelterStaffDashboard
          s={s}
          weatherSummary={weatherSummary}
          onSelectShelter={setSelectedShelterId}
          onNavigate={onNavigate}
        />
      </div>
    );
  }
  if (role === "volunteer" && person) {
    return <VolunteerDashboard s={s} person={person} onNavigate={onNavigate} />;
  }
  if (role === "admin") {
    return (
      <div className="stack">
        {weatherBanner}
        <AdminDashboard
          s={s}
          weatherSummary={weatherSummary}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  // Coordinator operational dashboard
  const lots = s.lots ?? [];
  const needs = s.needs ?? [];
  const claims = s.claims ?? [];
  const runs = claims.filter(active);
  const moving = runs.filter((c) => c.status !== "Reserved");
  const alerts = runs.filter((c) => c.surplus);
  const alertUsers = [...new Set(alerts.map((c) => c.user))];
  const surplusTotal = sum(alerts, (c) => c.surplus);
  const available = sum(lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(lots, (l) => (isActiveLot(l) && l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(lots, (l) => stock(s, l).delivered);
  const locationName = (id: string) => site(s, id)?.name || id;

  return (
    <div className="stack">
      {weatherBanner}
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
              ({alertUsers.join(", ")})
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
              const l = lots.find((x) => x.id === c.lot);
              const n = needs.find((x) => x.id === c.need);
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
