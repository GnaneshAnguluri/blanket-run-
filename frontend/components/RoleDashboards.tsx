import React from "react";
import { ArrowRight, CheckCircle2, ClipboardList, Package, Shirt, Truck } from "lucide-react";
import {
  type Person,
  type State,
  active,
  clean,
  demand,
  isActiveLot,
  isOpenNeed,
  site,
  stock,
  sum,
} from "../../packages/shared";
import type { OrgWeatherSummary } from "../../packages/weather-types";
import { useI18n } from "../i18n/context";
import {
  ShelterPriorityCard,
  computeShelterPriorityData,
} from "./ShelterPriorityCard";
import { EmptyState, MetricSummary, StatusBadge } from "./Shared";
import { useWeatherContext } from "./weather/weatherContext";

export function PointManagerDashboard({
  s,
  onNavigate,
}: {
  s: State;
  onNavigate: (key: string) => void;
}) {
  const { t } = useI18n();
  const lots = s.lots ?? [];
  const sites = s.sites ?? [];
  const usable = sum(lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const reserved = sum(lots, (l) => (isActiveLot(l) ? stock(s, l).reserved : 0));
  const needsWash = sum(lots, (l) =>
    isActiveLot(l) && l.condition === "Needs wash" ? l.qty : 0,
  );
  const damaged = sum(lots, (l) =>
    isActiveLot(l) && l.condition === "Damaged" ? l.qty : 0,
  );
  const points = sites.filter((x) => x.kind === "point");

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Package} label={t("Available stock", "उपलब्ध भंडार")} value={usable} sublabel={t("Unallocated clean stock", "अनारक्षित स्वच्छ भंडार")} tone="success" />
        <MetricSummary icon={Truck} label={t("Reserved stock", "आरक्षित भंडार")} value={reserved} sublabel={t("Assigned to claims", "दावों के लिए आरक्षित")} tone="secondary" />
        <MetricSummary icon={Shirt} label={t("Awaiting cleaning", "धुलाई की प्रतीक्षा में")} value={needsWash} sublabel={t("Requires washing", "धुलाई आवश्यक है")} tone="warning" />
        <MetricSummary icon={CheckCircle2} label={t("Damaged stock", "क्षतिग्रस्त भंडार")} value={damaged} sublabel={t("Unusable", "अनुपयोगी")} tone="critical" />
      </div>

      <article>
        <div className="panel-header">
          <h2>{t("Assigned collection centres", "सौंपे गए संग्रह केंद्र")} <span className="count-pill">{points.length}</span></h2>
          <button type="button" className="primary sm" onClick={() => onNavigate("intake")}>
            {t("Manage intake", "संग्रह प्रबंधन")} <ArrowRight />
          </button>
        </div>
        {!points.length ? (
          <EmptyState title={t("No collection centres assigned", "कोई संग्रह केंद्र नहीं सौंपा गया है")} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Collection centre", "संग्रह केंद्र")}</th>
                  <th>{t("Status", "स्थिति")}</th>
                  <th>{t("Available stock", "उपलब्ध भंडार")}</th>
                  <th>{t("Awaiting cleaning", "धुलाई आवश्यक")}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((pt) => {
                  const ptLots = lots.filter((l) => l.site === pt.id && isActiveLot(l));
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
  const { t, hi } = useI18n();
  const { weatherConfig } = useWeatherContext();
  const sites = s.sites ?? [];
  const needs = s.needs ?? [];
  const shelters = sites.filter((x) => x.kind === "shelter");
  const wxMap = new Map((weatherSummary?.shelters ?? []).map((v) => [v.siteId, v]));

  return (
    <div className="stack">
      <div className="between">
        <h2>{t("My shelter overview", "मेरे आश्रय स्थल का अवलोकन")}</h2>
        <button type="button" className="primary sm" onClick={() => onNavigate("shelters")}>
          {t("Manage requests", "अनुरोध प्रबंधन")} <ArrowRight />
        </button>
      </div>

      {!shelters.length ? (
        <EmptyState title={t("No shelters assigned to your account", "आपके खाते को कोई आश्रय स्थल नहीं सौंपा गया है")} />
      ) : (
        <div className="grid two">
          {shelters.map((sh) => {
            const data = computeShelterPriorityData(sh, s, wxMap.get(sh.id), weatherConfig);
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
          <h3><ClipboardList aria-hidden="true" /> {t("Shift handover summary", "शिफ्ट हैंडओवर सारांश")}</h3>
          <small>{t("Live values from current requests", "वर्तमान अनुरोधों से लाइव आँकड़े")}</small>
        </div>
        {shelters.map((sh) => {
          const open = needs.filter((n) => n.site === sh.id && isOpenNeed(n));
          const incoming = sum(open, (n) => demand(s, n).incoming);
          const gap = sum(open, (n) => demand(s, n).gap);
          return (
            <div className="op-item" key={`handover-${sh.id}`}>
              <div className="between">
                <b>{sh.name}</b>
                <small>
                  {t("Occupancy", "उपस्थिति")}: {sh.occupancy != null ? sh.occupancy : t("Not set", "दर्ज नहीं")}
                </small>
              </div>
              <small className="tabular">
                {hi
                  ? `${open.length} खुले अनुरोध · ${incoming} आने वाली आपूर्ति · ${gap} की कमी`
                  : `${open.length} open request${open.length === 1 ? "" : "s"} · ${incoming} incoming · ${gap} short`}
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
  const { t, itemName } = useI18n();
  const claims = s.claims ?? [];
  const lots = s.lots ?? [];
  const needs = s.needs ?? [];
  const mine = claims.filter((c) => active(c) && c.user === person.id);
  const completed = claims.filter((c) => c.status === "Delivered" && c.user === person.id);
  const locationName = (id: string) => site(s, id)?.name || id;

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Truck} label={t("Active tasks", "सक्रिय कार्य")} value={mine.length} sublabel={t("Assigned to you", "आपको सौंपे गए")} tone="primary" />
        <MetricSummary icon={CheckCircle2} label={t("Completed", "पूर्ण")} value={completed.length} sublabel={t("Verified deliveries", "सत्यापित वितरण")} tone="success" />
      </div>

      <article>
        <div className="panel-header">
          <h2>{t("My active tasks", "मेरे सक्रिय कार्य")}</h2>
          <button type="button" className="primary sm" onClick={() => onNavigate("route")}>
            {t("Open My route", "मेरा मार्ग खोलें")} <ArrowRight />
          </button>
        </div>
        {!mine.length ? (
          <EmptyState
            title={t("No active delivery tasks", "कोई सक्रिय वितरण कार्य नहीं")}
            description={t(
              "Open My route to pick up an eligible bundle.",
              "योग्य बंडल लेने के लिए मेरा मार्ग खोलें।",
            )}
            action={
              <button type="button" className="primary sm" onClick={() => onNavigate("route")}>
                {t("Browse matched pickups", "उपलब्ध पिकअप देखें")}
              </button>
            }
          />
        ) : (
          <div className="stack-sm">
            {mine.map((c) => {
              const l = lots.find((x) => x.id === c.lot);
              const n = needs.find((x) => x.id === c.need);
              return (
                <div className="op-item" key={c.id}>
                  <div className="between">
                    <b>{c.qty} {l ? itemName(l.item) : t("items", "वस्तुएँ")}</b>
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
