import React, { useEffect, useMemo, useRef, useState } from "react";
import { List, Map as MapIcon } from "lucide-react";
import {
  type Claim,
  type MatchResult,
  type Person,
  type State,
  active,
  load,
  matches,
  mode,
  site,
  vehicles,
} from "../../packages/shared";
import { fetchMatches } from "../api";
import WinterMap, { type MapFilter } from "../Map";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { ActiveRunCard, MatchedLotCard } from "./RouteCards";
import { useWeatherContext } from "./weather/weatherContext";
import {
  ConfirmDialog,
  EmptyState,
  PhotoButton,
  StatusBadge,
} from "./Shared";

export function RouteView({
  s,
  person,
  busy,
  submit,
  t: _t,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
  const { t, itemName, statusName, vehicleName, formatLocaleDate } = useI18n();
  const { weatherMap, weatherConfig } = useWeatherContext();
  const user = person.id;
  const [viewTab, setViewTab] = useState<"stops" | "history">("stops");
  const [mobilePane, setMobilePane] = useState<"list" | "map">("list");
  const [mapFilter, setMapFilter] = useState<MapFilter>("all");
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [returnTarget, setReturnTarget] = useState<Claim | null>(null);
  const [remoteMatches, setRemoteMatches] = useState<MatchResult[] | null>(null);
  const matchReqRef = useRef(0);

  const sites = s.sites ?? [];
  const lots = s.lots ?? [];
  const needs = s.needs ?? [];
  const claims = s.claims ?? [];
  const selectedSite = useMemo(
    () => (selectedSiteId ? sites.find((x) => x.id === selectedSiteId) ?? null : null),
    [sites, selectedSiteId],
  );

  const runs = useMemo(() => claims.filter(active), [claims]);
  const mine = useMemo(() => runs.filter((c) => c.user === user), [runs, user]);
  const historyClaims = useMemo(
    () =>
      claims
        .filter((c) => c.user === user && !active(c))
        .sort((a, b) => (b.done ?? b.created) - (a.done ?? a.created)),
    [claims, user],
  );
  const vehicle = mode(s, user);
  const cap = vehicles[vehicle] ?? vehicles.Walk;

  useEffect(() => {
    let mounted = true;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setRemoteMatches(null);
      return () => {
        mounted = false;
      };
    }
    const id = ++matchReqRef.current;
    fetchMatches()
      .then((res) => {
        if (mounted && id === matchReqRef.current && Array.isArray(res.items)) {
          setRemoteMatches(res.items);
        }
      })
      .catch(() => {
        if (mounted && id === matchReqRef.current) setRemoteMatches(null);
      });
    return () => {
      mounted = false;
    };
  }, [s.version, user, vehicle, mine.length]);

  const candidates = useMemo(
    () => remoteMatches ?? matches(s, user, undefined, weatherMap, weatherConfig),
    [remoteMatches, s, user, weatherMap, weatherConfig],
  );
  const candidateLots = useMemo(() => {
    const seen = new Set<string>();
    const out: MatchResult["l"][] = [];
    for (const m of candidates) {
      if (!seen.has(m.l.id)) {
        seen.add(m.l.id);
        out.push(m.l);
      }
    }
    return out;
  }, [candidates]);
  const used = load(s, user);
  const locationName = (id: string) => site(s, id)?.name || id;

  return (
    <div className="stack">
      <article>
        <div className="between">
          <div>
            <h2 className="tabular">
              {t("Vehicle capacity", "वाहन क्षमता")} · {used} / {cap}
            </h2>
            <small>{t("Select your active vehicle to recalculate eligible bundles.", "उपयुक्त बंडल पुनः गिनने के लिए अपना सक्रिय वाहन चुनें।")}</small>
          </div>
          <div className="row">
            <select aria-label={t("Vehicle", "वाहन")} style={{ width: "auto", minWidth: 140 }} value={vehicle} disabled={busy} onChange={(e) => submit("shift", { vehicle: e.target.value })}>
              {Object.keys(vehicles).map((x) => <option key={x} value={x}>{vehicleName(x)}</option>)}
            </select>
            <div className="tabs view-toggle-mobile" role="tablist" aria-label={t("Switch list or map", "सूची या मानचित्र बदलें")}>
              <button type="button" role="tab" aria-selected={mobilePane === "list"} className={mobilePane === "list" ? "tab active" : "tab"} onClick={() => setMobilePane("list")}>
                <List /> {t("List", "सूची")}
              </button>
              <button type="button" role="tab" aria-selected={mobilePane === "map"} className={mobilePane === "map" ? "tab active" : "tab"} onClick={() => setMobilePane("map")}>
                <MapIcon /> {t("Map", "मानचित्र")}
              </button>
            </div>
          </div>
        </div>
        <div className="bar primary mt-8">
          <i style={{ width: Math.min(100, (100 * used) / cap) + "%" }} />
        </div>
      </article>

      <article className={mobilePane === "list" ? "mapbox route-hide-mobile" : "mapbox"}>
        <div className="between">
          <div className="tabs" role="tablist" aria-label={t("Map filter", "मानचित्र फ़िल्टर")}>
            {(
              [
                ["all", t("All sites", "सभी स्थल")],
                ["critical", statusName("Critical")],
                ["hubs", t("Hubs", "संग्रह केंद्र")],
                ["runs", t("Active runs", "सक्रिय फेरे")],
              ] as const
            ).map(([k, lbl]) => (
              <button key={k} type="button" role="tab" aria-selected={mapFilter === k} className={mapFilter === k ? "tab active" : "tab"} onClick={() => setMapFilter(k)}>
                {lbl}
              </button>
            ))}
          </div>
          <div className="map-legend">
            <span><i className="legend-dot hub" />{t("Hub", "संग्रह केंद्र")}</span>
            <span><i className="legend-dot shelter" />{t("Shelter", "आश्रय स्थल")}</span>
            <span><i className="legend-dot critical" />{statusName("Critical")}</span>
            <span><i className="legend-dot surplus" />{t("Surplus", "अधिशेष")}</span>
          </div>
        </div>
        <WinterMap s={s} tall filter={mapFilter} weatherMap={weatherMap} weatherConfig={weatherConfig} onSelectSite={(x) => setSelectedSiteId(x.id)} />
        {selectedSite && (
          <div className="op-item">
            <div className="between">
              <b>{selectedSite.name}</b>
              <div className="row">
                <StatusBadge label={statusName(selectedSite.kind)} tone={selectedSite.kind} />
                <button type="button" className="ghost sm" onClick={() => setSelectedSiteId(null)}>{t("Dismiss", "बंद करें")}</button>
              </div>
            </div>
            <small>{selectedSite.ward} · {Number.isFinite(selectedSite.lat) && Number.isFinite(selectedSite.lng) ? `${selectedSite.lat.toFixed(4)}, ${selectedSite.lng.toFixed(4)}` : t("Coordinates unavailable", "निर्देशांक अनुपलब्ध")}{selectedSite.address ? ` · ${selectedSite.address}` : ""}</small>
          </div>
        )}
      </article>

      <div className={`grid two${mobilePane === "map" ? " route-hide-mobile" : ""}`}>
        <article>
          <div className="panel-header">
            <h2>{t("My stops", "मेरे पड़ाव")}</h2>
            <div className="tabs" role="tablist" aria-label={t("Route tabs", "मार्ग टैब")}>
              <button type="button" role="tab" aria-selected={viewTab === "stops"} className={viewTab === "stops" ? "tab active" : "tab"} onClick={() => setViewTab("stops")}>
                {t("Active", "सक्रिय")} ({mine.length})
              </button>
              <button type="button" role="tab" aria-selected={viewTab === "history"} className={viewTab === "history" ? "tab active" : "tab"} onClick={() => setViewTab("history")}>
                {t("History", "इतिहास")} ({historyClaims.length})
              </button>
            </div>
          </div>

          {viewTab === "stops" ? (
            mine.length > 0 ? (
              <div className="stack-sm">
                {mine.map((c) => (
                  <ActiveRunCard key={c.id} s={s} claim={c} user={user} busy={busy} submit={submit} onReturn={setReturnTarget} weatherMap={weatherMap} weatherConfig={weatherConfig} t={t} />
                ))}
              </div>
            ) : (
              <EmptyState title={t("No active stops", "कोई सक्रिय पड़ाव नहीं")} description={t("Claim a matched pickup to start a run.", "फेरा शुरू करने के लिए एक मेल खाता पिकअप आरक्षित करें।")} />
            )
          ) : historyClaims.length > 0 ? (
            <div className="stack-sm">
              {historyClaims.map((c) => {
                const l = lots.find((x) => x.id === c.lot);
                const n = needs.find((x) => x.id === c.need);
                return (
                  <section className="op-item" key={c.id}>
                    <div className="between">
                      <b>{c.qty} {l ? itemName(l.item) : t("items", "वस्तुएँ")} -&gt; {n ? locationName(n.site) : c.need}</b>
                      <StatusBadge label={statusName(c.status)} tone={c.status} />
                    </div>
                    <small className="tabular">{t("Claim", "दावा")} {c.id} · {formatLocaleDate(c.done ?? c.created, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
                    {c.photo && (
                      <div className="row"><PhotoButton photoKey={c.photo} title={`${t("Delivery", "डिलीवरी")} ${c.id}`} /></div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : (
            <EmptyState title={t("No past deliveries yet", "अभी तक कोई पिछली डिलीवरी नहीं")} />
          )}
        </article>

        <article>
          <div className="panel-header">
            <h2>
              {t("Matched pickups", "मेल खाते पिकअप")} <span className="count-pill">{candidateLots.length}</span>
            </h2>
          </div>
          {!candidateLots.length ? (
            <EmptyState title={t("No matching bundles", "कोई मेल खाते बंडल नहीं")} description={t("No whole bundles fit your vehicle and open requests.", "कोई पूरा बंडल आपके वाहन और खुले अनुरोधों में फिट नहीं बैठता।")} />
          ) : (
            <div className="stack-sm">
              {candidateLots.map((l) => (
                <MatchedLotCard key={l.id} s={s} lot={l} options={candidates.filter((m) => m.l.id === l.id)} busy={busy} submit={submit} t={t} />
              ))}
            </div>
          )}
        </article>
      </div>

      {returnTarget && (
        <ConfirmDialog
          title={returnTarget.status === "Reserved" ? t("Release reservation", "आरक्षण मुक्त करें") : t("Confirm return to point", "संग्रह केंद्र पर वापसी की पुष्टि करें")}
          description={returnTarget.status === "Reserved" ? t("Release this reservation so another volunteer can claim it?", "क्या यह आरक्षण मुक्त करें ताकि दूसरा स्वयंसेवक इसे ले सके?") : t("Are the items physically back at the collection point?", "क्या सामग्री संग्रह केंद्र पर वापस पहुँच गई है?")}
          confirmLabel={returnTarget.status === "Reserved" ? t("Release", "मुक्त करें") : t("Confirm return", "वापसी की पुष्टि करें")}
          danger
          busy={busy}
          onCancel={() => setReturnTarget(null)}
          onConfirm={async () => {
            if (await submit("release", { claim: returnTarget.id })) {
              setReturnTarget(null);
            }
          }}
        />
      )}
    </div>
  );
}
