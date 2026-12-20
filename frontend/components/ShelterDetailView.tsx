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
import { useI18n } from "../i18n/context";
import { computeShelterPriorityData } from "./ShelterPriorityCard";
import { ShelterWeatherPanel } from "./weather/ShelterWeatherPanel";
import { useWeatherContext } from "./weather/weatherContext";
import { EmptyState, HistoryList, StatusBadge } from "./Shared";

type DetailTab =
  | "overview"
  | "weather"
  | "inventory"
  | "requests"
  | "distribution"
  | "occupancy"
  | "audit";

const DETAIL_TABS: ReadonlyArray<[DetailTab, string, string]> = [
  ["overview", "Overview", "अवलोकन"],
  ["weather", "Weather", "मौसम"],
  ["inventory", "Inventory", "भंडार"],
  ["requests", "Requests & claims", "अनुरोध व दावे"],
  ["distribution", "Distribution", "वितरण"],
  ["occupancy", "Occupancy & info", "उपस्थिति व जानकारी"],
  ["audit", "Activity & audit", "गतिविधि व ऑडिट"],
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
  const { t, hi, itemName, sizeName, formatLocaleDate } = useI18n();
  const { weatherConfig } = useWeatherContext();
  const canPlanSupply = role === "admin" || role === "coordinator";
  const canEditSite = role === "admin" || role === "coordinator";
  const [tab, setTab] = useState<DetailTab>("overview");
  const sh = (s.sites ?? []).find((x) => x.id === siteId);

  const shelterClaims = useMemo(() => {
    if (!sh) return [];
    const needIds = new Set((s.needs ?? []).filter((n) => n.site === sh.id).map((n) => n.id));
    return (s.claims ?? []).filter((c) => needIds.has(c.need));
  }, [s.needs, s.claims, sh]);

  const nearbyPoints = useMemo(() => {
    if (!sh) return [];
    const valid = Number.isFinite(sh.lat) && Number.isFinite(sh.lng);
    return (s.sites ?? [])
      .filter((x) => x.kind === "point" && isActiveSite(x))
      .map((pt) => {
        const lots = (s.lots ?? []).filter((l) => l.site === pt.id && clean(l) && stock(s, l).left > 0);
        const totalFree = lots.reduce((n, l) => n + stock(s, l).left, 0);
        const dist = valid && Number.isFinite(pt.lat) && Number.isFinite(pt.lng) ? distance(pt, sh) : null;
        return { pt, lots, totalFree, dist };
      })
      .sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity));
  }, [s.sites, s.lots, sh]);

  if (!sh) {
    return (
      <EmptyState
        title={t("Shelter not found", "आश्रय स्थल नहीं मिला")}
        action={<button type="button" onClick={onBack}>{t("Back to queue", "सूची पर वापस जाएं")}</button>}
      />
    );
  }

  const data = computeShelterPriorityData(sh, s, weatherView, weatherConfig);

  return (
    <div className="stack">
      <article className="stack-sm">
        <div className="between">
          <div className="row">
            <button type="button" className="sm ghost" onClick={onBack}>
              <ArrowLeft /> {t("Back", "वापस")}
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
              {t("Post request", "अनुरोध दर्ज करें")}
            </button>
            {canPlanSupply && (
              <button type="button" className="sm" onClick={() => onNavigate("distribution")}>
                {t("Prepare supply proposal", "आपूर्ति प्रस्ताव तैयार करें")}
              </button>
            )}
            {canEditSite && (
              <button type="button" className="sm" onClick={() => onNavigate("sites")}>
                {t("Update shelter information", "आश्रय स्थल जानकारी अद्यतन करें")}
              </button>
            )}
          </div>
        </div>

        <div className="kpis mt-8">
          <div className="metric-card">
            <span className="metric-head">{t("Priority", "प्राथमिकता")}</span>
            <div className="metric-value">
              <StatusBadge label={data.topNeedPriority !== "None" ? data.topNeedPriority : "Active"} />
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">{t("Weather risk", "मौसम जोखिम")}</span>
            <div className="metric-value">
              <StatusBadge label={weatherView?.risk.level ?? "Unknown"} />
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">{t("Occupancy", "उपस्थिति")}</span>
            <div className="metric-value">
              <strong className="tabular">{sh.occupancy != null ? sh.occupancy : "—"}</strong>
              <small>{sh.occupancy != null ? t("recorded", "दर्ज") : t("not recorded", "दर्ज नहीं")}</small>
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-head">{t("Shortage", "कमी")}</span>
            <div className="metric-value">
              <strong className={`tabular${data.shortage > 0 ? " text-danger" : " text-success"}`}>
                {data.shortage}
              </strong>
              <small>{t("items", "वस्तुएँ")}</small>
            </div>
          </div>
        </div>

        <div className="tabs mt-8" role="tablist" aria-label={t("Shelter detail sections", "आश्रय स्थल विवरण अनुभाग")}>
          {DETAIL_TABS.map(([k, en, hiLbl]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? "tab active" : "tab"}
              onClick={() => setTab(k)}
            >
              {hi ? hiLbl : en}
            </button>
          ))}
        </div>
      </article>

      {tab === "overview" && (
        <div className="grid two">
          <article className="stack-sm">
            <h3>{t("Demand & coverage summary", "माँग और कवरेज सारांश")}</h3>
            <div className="meta-grid">
              <div><small>{t("Estimated demand", "अनुमानित माँग")}</small><b>{data.totalDemand}</b></div>
              <div><small>{t("Delivered / received stock", "वितरित / प्राप्त भंडार")}</small><b>{data.delivered}</b></div>
              <div><small>{t("Reserved stock", "आरक्षित भंडार")}</small><b>{data.reserved}</b></div>
              <div><small>{t("In transit / incoming", "मार्ग में / आने वाला")}</small><b>{data.incoming}</b></div>
              <div><small>{t("Active runs", "सक्रिय फेरे")}</small><b>{data.activeRunCount}</b></div>
              <div><small>{t("Supply coverage", "आपूर्ति कवरेज")}</small><b>{data.coveragePct != null ? `${data.coveragePct}%` : "—"}</b></div>
            </div>
          </article>
          <article className="stack-sm">
            <h3>{t("Nearby collection centres", "निकटवर्ती संग्रह केंद्र")}</h3>
            {nearbyPoints.length === 0 ? (
              <EmptyState title={t("No active collection centres", "कोई सक्रिय संग्रह केंद्र नहीं")} />
            ) : (
              nearbyPoints.slice(0, 4).map(({ pt, totalFree, dist }) => (
                <div className="op-item" key={pt.id}>
                  <div className="between">
                    <b>{pt.name}</b>
                    <small className="tabular">{dist !== null ? `${dist.toFixed(1)} ${t("km straight-line", "किमी सीधी दूरी")}` : t("Distance unavailable", "दूरी अनुपलब्ध")}</small>
                  </div>
                  <small>
                    {pt.ward} · {hi ? `${totalFree} अनारक्षित स्वच्छ वस्तुएँ` : `${totalFree} unallocated clean items`}
                  </small>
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
            title={t("Weather details unavailable", "मौसम विवरण अनुपलब्ध")}
            description={t("Open the Weather page to update shelter-specific Open-Meteo forecasts.", "आश्रय स्थल के Open-Meteo पूर्वानुमान अद्यतन करने के लिए मौसम पृष्ठ खोलें।")}
            action={<button type="button" onClick={() => onNavigate("weather")}>{t("Open Weather", "मौसम खोलें")}</button>}
          />
        )
      )}

      {tab === "inventory" && (
        <article>
          <h3>{t("Shelter supply pipeline (separate from hub stock)", "आश्रय स्थल आपूर्ति श्रृंखला (संग्रह केंद्र भंडार से अलग)")}</h3>
          {data.openNeeds.length === 0 ? (
            <div className="mt-8"><EmptyState title={t("No open item requests for this shelter", "इस आश्रय स्थल के लिए कोई खुला अनुरोध नहीं है")} /></div>
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead>
                  <tr><th>{t("Item", "वस्तु")}</th><th>{t("Size / Warmth", "आकार / गर्मी")}</th><th>{t("Requested", "अनुरोधित")}</th><th>{t("Delivered", "वितरित")}</th><th>{t("Reserved", "आरक्षित")}</th><th>{t("Incoming", "मार्ग में")}</th><th>{t("Shortage", "कमी")}</th></tr>
                </thead>
                <tbody>
                  {data.openNeeds.map((n) => {
                    const d = demand(s, n);
                    return (
                      <tr key={n.id}>
                        <td><b>{itemName(n.item)}</b><small>{n.id}</small></td>
                        <td>{sizeName(n.size)} / {n.warmth}+</td>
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
          <h3>{hi ? `अनुरोध व दावे (${shelterClaims.length} दावे)` : `Requests & claims (${shelterClaims.length} claims)`}</h3>
          {shelterClaims.length === 0 ? (
            <div className="mt-8"><EmptyState title={t("No claims linked to this shelter yet", "इस आश्रय स्थल से अभी कोई दावा जुड़ा नहीं है")} /></div>
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead>
                  <tr><th>{t("Claim ID", "दावा ID")}</th><th>{t("Volunteer", "स्वयंसेवक")}</th><th>{t("Qty", "मात्रा")}</th><th>{t("Status", "स्थिति")}</th><th>{t("Updated", "अद्यतन")}</th></tr>
                </thead>
                <tbody>
                  {shelterClaims.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.id}</b></td>
                      <td>{c.user}</td>
                      <td className="tabular">{c.qty}</td>
                      <td><StatusBadge label={c.status} /></td>
                      <td className="tabular"><small>{formatLocaleDate(c.done ?? c.created, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td>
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
          <h3>{t("Nearby collection-centre stock", "निकटवर्ती संग्रह केंद्र भंडार")}</h3>
          <div className="table-wrap mt-12">
            <table>
              <thead>
                <tr><th>{t("Collection centre", "संग्रह केंद्र")}</th><th>{t("Ward", "वार्ड")}</th><th>{t("Distance", "दूरी")}</th><th>{t("Available stock", "उपलब्ध भंडार")}</th><th>{t("Items", "वस्तुएँ")}</th></tr>
              </thead>
              <tbody>
                {nearbyPoints.map(({ pt, lots, totalFree, dist }) => {
                  const byItem = new Map<string, number>();
                  for (const l of lots) byItem.set(l.item, (byItem.get(l.item) ?? 0) + stock(s, l).left);
                  const breakdown = [...byItem.entries()].map(([k, v]) => `${v} ${itemName(k)}`).join(", ");
                  return (
                    <tr key={pt.id}>
                      <td><b>{pt.name}</b></td>
                      <td>{pt.ward}</td>
                      <td className="tabular">{dist !== null ? `${dist.toFixed(1)} ${t("km straight-line", "किमी सीधी दूरी")}` : t("Unavailable", "अनुपलब्ध")}</td>
                      <td className="tabular">{totalFree}</td>
                      <td><small>{breakdown || t("None", "कोई नहीं")}</small></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <small className="mt-8">{t("Stock shown is unallocated collection centre inventory and is not reserved for this shelter.", "दिखाया गया भंडार अनारक्षित संग्रह केंद्र भंडार है और इस आश्रय स्थल के लिए आरक्षित नहीं है।")}</small>
        </article>
      )}

      {tab === "occupancy" && (
        <article className="stack-sm">
          <h3>{t("Occupancy & shelter information", "उपस्थिति और आश्रय स्थल जानकारी")}</h3>
          <div className="meta-grid">
            <div><small>{t("Occupancy", "उपस्थिति")}</small><b>{sh.occupancy != null ? sh.occupancy : t("Not recorded", "दर्ज नहीं")}</b></div>
            <div><small>{t("Coordinates", "निर्देशांक")}</small><b className="tabular">{Number.isFinite(sh.lat) && Number.isFinite(sh.lng) ? `${sh.lat.toFixed(4)}, ${sh.lng.toFixed(4)}` : t("Missing", "अनुपलब्ध")}</b></div>
            <div><small>{t("Address", "पता")}</small><b>{sh.address || t("Not provided", "दर्ज नहीं")}</b></div>
            <div><small>{t("Contact", "संपर्क")}</small><b>{sh.contact || t("Not provided", "दर्ज नहीं")}</b></div>
          </div>
          {canEditSite && (
            <button type="button" className="sm" style={{ alignSelf: "flex-start" }} onClick={() => onNavigate("sites")}>
              {t("Update shelter information", "आश्रय स्थल जानकारी अद्यतन करें")}
            </button>
          )}
        </article>
      )}

      {tab === "audit" && (
        <article>
          <h3>{t("Activity & audit timeline", "गतिविधि व ऑडिट समयरेखा")}</h3>
          <div className="mt-12"><HistoryList entries={sh.history} /></div>
        </article>
      )}
    </div>
  );
}
