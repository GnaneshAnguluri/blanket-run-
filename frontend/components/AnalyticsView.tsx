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
import { useI18n } from "../i18n/context";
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
  const { t, hi, statusName } = useI18n();
  const claims = useMemo(() => (Array.isArray(s.claims) ? s.claims : []), [s.claims]);
  const lots = useMemo(() => (Array.isArray(s.lots) ? s.lots : []), [s.lots]);
  const sites = useMemo(() => (Array.isArray(s.sites) ? s.sites : []), [s.sites]);
  const needs = useMemo(() => (Array.isArray(s.needs) ? s.needs : []), [s.needs]);
  const runs = useMemo(() => claims.filter(active), [claims]);
  const moving = useMemo(() => runs.filter((c) => c.status !== "Reserved"), [runs]);
  const available = sum(lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(lots, (l) => (isActiveLot(l) && l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(lots, (l) => stock(s, l).delivered);

  const deliveredClaims = useMemo(
    () => claims.filter((c) => c.status === "Delivered"),
    [claims],
  );
  const locationName = (id: string) => site(s, id)?.name || id;
  const lotCountText = (units: number, count: number) =>
    hi
      ? `${units} इकाइयाँ (${count} लॉट)`
      : `${units} units (${count} ${count === 1 ? "lot" : "lots"})`;

  const siteSummary = useMemo(() => {
    const counts = {
      pointActive: 0,
      pointInactive: 0,
      pointArchived: 0,
      shelterActive: 0,
      shelterInactive: 0,
      shelterArchived: 0,
    };
    for (const st of sites) {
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
  }, [sites]);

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
    for (const l of lots) {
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
  }, [s, lots]);

  return (
    <div className="stack">
      <div className="kpis">
        <MetricSummary icon={Package} label={t("Available", "उपलब्ध")} value={available} sublabel={t("Clean items", "स्वच्छ सामग्री")} tone="success" />
        <MetricSummary icon={Shirt} label={t("Quarantined", "अलग रखी सामग्री")} value={held} sublabel={t("Awaiting cleaning", "धुलाई प्रतीक्षित")} tone="warning" />
        <MetricSummary icon={Truck} label={t("In transit", "मार्ग में")} value={sum(moving, (c) => c.qty)} sublabel={hi ? `${moving.length} फेरे` : plural(moving.length, "run")} tone="secondary" />
        <MetricSummary icon={CheckCircle2} label={t("Delivered", "वितरित")} value={delivered} sublabel={t("Verified items", "सत्यापित सामग्री")} tone="primary" />
      </div>

      <DistributionPlanner s={s} />

      <div className="grid two">
        <article>
          <h2>{t("Site status summary", "स्थल स्थिति सारांश")}</h2>
          <div className="meta-grid meta-grid-2 mt-12">
            <div><small>{t("Points active", "सक्रिय संग्रह केंद्र")}</small><b>{siteSummary.pointActive}</b></div>
            <div><small>{t("Points inactive / archived", "निष्क्रिय / संग्रहीत संग्रह केंद्र")}</small><b>{siteSummary.pointInactive} / {siteSummary.pointArchived}</b></div>
            <div><small>{t("Shelters active", "सक्रिय आश्रय स्थल")}</small><b>{siteSummary.shelterActive}</b></div>
            <div><small>{t("Shelters inactive / archived", "निष्क्रिय / संग्रहीत आश्रय स्थल")}</small><b>{siteSummary.shelterInactive} / {siteSummary.shelterArchived}</b></div>
          </div>
        </article>

        <article>
          <h2>{t("Lot status breakdown", "लॉट स्थिति विवरण")}</h2>
          <div className="meta-grid meta-grid-2 mt-12">
            <div><small>{t("Active clean stock", "सक्रिय स्वच्छ उपलब्ध भंडार")}</small><b>{lotCountText(lotBreakdown.cleanLeft, lotBreakdown.cleanLots)}</b></div>
            <div><small>{t("Needs wash", "धुलाई आवश्यक")}</small><b>{lotCountText(lotBreakdown.washUnits, lotBreakdown.washLots)}</b></div>
            <div><small>{t("Damaged", "क्षतिग्रस्त")}</small><b>{lotCountText(lotBreakdown.damagedUnits, lotBreakdown.damagedLots)}</b></div>
            <div><small>{t("Archived lots", "संग्रहीत लॉट")}</small><b>{lotCountText(lotBreakdown.archivedUnits, lotBreakdown.archivedLots)}</b></div>
          </div>
        </article>
      </div>

      <article>
        <div className="panel-header">
          <h2>
            {t("Handover records", "हैंडओवर रिकॉर्ड")}{" "}
            <span className="count-pill">{deliveredClaims.length}</span>
          </h2>
        </div>
        {!deliveredClaims.length ? (
          <EmptyState title={t("No completed handovers yet", "अभी तक कोई हैंडओवर पूरा नहीं हुआ")} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t("Volunteer", "स्वयंसेवक")}</th>
                  <th>{t("Destination", "गंतव्य")}</th>
                  <th>{t("Quantity", "मात्रा")}</th>
                  <th>{t("Duration", "अवधि")}</th>
                  <th>{t("Status", "स्थिति")}</th>
                  <th>{t("Photo", "फ़ोटो")}</th>
                </tr>
              </thead>
              <tbody>
                {deliveredClaims.map((c) => {
                  const need = needs.find((n) => n.id === c.need);
                  const dest = need ? locationName(need.site) : c.need;
                  const diffMs = (c.done || c.created) - c.created;
                  const durationLabel = Number.isFinite(diffMs)
                    ? hi
                      ? `${Math.max(0, Math.round(diffMs / 60000))} मिनट`
                      : `${Math.max(0, Math.round(diffMs / 60000))} min`
                    : "—";
                  return (
                    <tr key={c.id}>
                      <td><b>{c.user}</b><small>{c.id}</small></td>
                      <td>{dest}</td>
                      <td className="tabular">{hi ? `${c.qty} वस्तुएँ` : `${c.qty} items`}</td>
                      <td className="tabular">{durationLabel}</td>
                      <td><StatusBadge label={statusName("Delivered")} tone="Delivered" /></td>
                      <td><PhotoButton photoKey={c.photo} title={`${t("Delivery", "डिलीवरी")} ${c.id}`} /></td>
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
          <h2>{t("Unmet needs by ward", "वार्ड के अनुसार अपूर्ण अनुरोध")}</h2>
        </div>
        <div className="shelter-grid">
          {sites
            .filter((x) => x.kind === "shelter")
            .map((x) => {
              const shelterNeeds = needs.filter((n) => n.site === x.id);
              const st = x.status ?? "active";
              return (
                <section className="shelter-card" key={x.id}>
                  <div className="between">
                    <b>{x.ward} · {x.name}</b>
                    <StatusBadge label={statusName(st)} tone={st} />
                  </div>
                  {shelterNeeds.length ? (
                    shelterNeeds.map((n) => (
                      <NeedSummaryCard key={n.id} s={s} n={n} />
                    ))
                  ) : (
                    <small>{t("No requests logged", "कोई अनुरोध दर्ज नहीं")}</small>
                  )}
                </section>
              );
            })}
        </div>
      </article>
    </div>
  );
}
