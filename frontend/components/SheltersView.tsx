import React, { useMemo, useState } from "react";
import { Edit3, Eye, RotateCw } from "lucide-react";
import {
  type Need,
  type Person,
  type State,
  active,
  demand,
  effectiveNeedPriority,
  isActiveSite,
  needState,
  priorityModes,
  site,
  sizes,
  userSiteIds,
  weights,
} from "../../packages/shared";
import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "../../packages/weather-types";
import { local } from "../api";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { ConfirmDialog, DetailInspector, EmptyState, FilterBar, HistoryButton, HistoryDrawer, HistoryList, SearchInput, Select, StatusBadge, values } from "./Shared";
import { NeedEditModal } from "./NeedEditModal";
import { useWeatherContext } from "./weather/weatherContext";

export function NeedSummaryCard({
  s,
  n,
  actions,
  weatherMap,
  weatherConfig,
}: {
  s: State;
  n: Need;
  actions?: React.ReactNode;
  weatherMap?: Record<string, ShelterWeatherRecord>;
  weatherConfig?: WeatherConfig;
}) {
  const { t, hi, itemName, sizeName, statusName } = useI18n();
  const a = demand(s, n);
  const st = needState(n);
  const resolved = effectiveNeedPriority(s, n, weatherMap, weatherConfig);
  const badgeLabel =
    st !== "open"
      ? statusName(st)
      : n.priority === "Auto"
        ? `${statusName("Auto")} · ${statusName(resolved)}`
        : statusName(n.priority);
  const badgeTone = st !== "open" ? st : resolved;
  const locationName = site(s, n.site)?.name || n.site;
  return (
    <section className="op-item">
      <div className="between">
        <b>{locationName}</b>
        <StatusBadge label={badgeLabel} tone={badgeTone} />
      </div>
      <small>
        {itemName(n.item)} · {sizeName(n.size)} · {t("Warmth", "गर्माहट")} {n.warmth}+ · {n.id}
      </small>
      {n.notes && <small>{t("Notes", "टिप्पणी")}: {n.notes}</small>}
      <div className="bar">
        <i style={{ width: (100 * a.delivered) / (n.qty || 1) + "%" }} />
        <i style={{ width: (100 * a.incoming) / (n.qty || 1) + "%" }} />
      </div>
      <small className="tabular">
        {hi
          ? `${a.delivered} वितरित · ${a.incoming} आ रहा है · ${n.qty} में से ${a.gap} कम`
          : `${a.delivered} delivered · ${a.incoming} incoming · ${a.gap} short of ${n.qty}`}
      </small>
      {actions}
    </section>
  );
}

export function SheltersView({
  s,
  person,
  busy,
  submit,
  t: _t,
  weatherMap: weatherMapProp,
  weatherConfig: weatherConfigProp,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
  weatherMap?: Record<string, ShelterWeatherRecord>;
  weatherConfig?: WeatherConfig;
}) {
  const { t, hi, itemName, sizeName, statusName } = useI18n();
  const wx = useWeatherContext();
  const weatherMap = weatherMapProp ?? wx.weatherMap;
  const weatherConfig = weatherConfigProp ?? wx.weatherConfig;
  const { highMinC, criticalMinC } = (weatherConfig ?? DEFAULT_WEATHER_CONFIG).coldThresholds;
  const privileged = person.role === "admin" || person.role === "coordinator";
  const assigned = userSiteIds(person);
  const activeShelters = useMemo(
    () => (s.sites ?? []).filter((x) => x.kind === "shelter" && isActiveSite(x) && (privileged || assigned.includes(x.id))),
    [s.sites, privileged, assigned],
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "paused" | "cancelled">("all");
  const [sortBy, setSortBy] = useState<"priority" | "gap">("priority");
  const [editingNeed, setEditingNeed] = useState<Need | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Need | null>(null);
  const [rotateTarget, setRotateTarget] = useState<Need | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Need | null>(null);
  const [inspectedNeedId, setInspectedNeedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const inspectedNeed = useMemo(() => (inspectedNeedId ? (s.needs ?? []).find((n) => n.id === inspectedNeedId) ?? null : null), [s.needs, inspectedNeedId]);

  const runs = useMemo(() => (s.claims ?? []).filter(active), [s.claims]);
  const prioRank: Record<string, number> = { Critical: 3, High: 2, Normal: 1 };
  const itemOptions = useMemo(() => Object.keys(weights).map((k) => ({ value: k, label: itemName(k) })), [itemName]);
  const sizeOptions = useMemo(() => sizes.map((k) => ({ value: k, label: sizeName(k) })), [sizeName]);
  const priorityOptions = useMemo(() => priorityModes.map((k) => ({ value: k, label: statusName(k) })), [statusName]);

  const visibleNeeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (s.needs ?? [])
      .filter((n) => {
        if (statusFilter !== "all" && needState(n) !== statusFilter) return false;
        if (!q) return true;
        const shName = site(s, n.site)?.name || n.site;
        const resolved = effectiveNeedPriority(s, n, weatherMap, weatherConfig);
        return [n.id, shName, n.item, itemName(n.item), n.priority, statusName(n.priority), resolved, statusName(resolved), n.notes || ""].join(" ").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortBy === "gap") return demand(s, b).gap - demand(s, a).gap;
        const pa = effectiveNeedPriority(s, a, weatherMap, weatherConfig);
        const pb = effectiveNeedPriority(s, b, weatherMap, weatherConfig);
        return (prioRank[pb] || 0) - (prioRank[pa] || 0) || demand(s, b).gap - demand(s, a).gap;
      });
  }, [s, statusFilter, search, sortBy, weatherMap, weatherConfig, itemName, statusName]);

  const setNeedStatus = async (id: string, status: "open" | "paused") => {
    setBusyId(id);
    try { await submit("need_status", { need: id, status }); } finally { setBusyId(null); }
  };

  const canManageNeed = (n: Need) => privileged || assigned.includes(n.site);
  const showDemoPin = (n: Need) =>
    local &&
    n.id.startsWith("N") &&
    !n.history?.some((h) => h.action === "rotate_pin" || h.action === "rotate");

  return (
    <div className="grid two">
      <article>
        <div className="panel-header">
          <h2>{t("Post a request", "नया अनुरोध दर्ज करें")}</h2>
        </div>
      {!activeShelters.length ? (
          <EmptyState
            title={t("No active shelters assigned", "कोई सक्रिय आश्रय स्थल निर्दिष्ट नहीं है")}
            description={t("Ask an administrator or coordinator to assign an active shelter to your account.", "किसी प्रशासक या समन्वयक से अपने खाते में सक्रिय आश्रय स्थल जोड़ने के लिए कहें।")}
          />
        ) : (
          <form onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = values(form);
            await submit("need", { ...f, qty: Number(f.qty), warmth: Number(f.warmth), notes: String(f.notes || "").trim() || undefined }, form);
          }}>
            <label>
              {t("Shelter", "आश्रय स्थल")}
              <select name="site" required>{activeShelters.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
            </label>
            <div className="pair">
              <Select name="item" label={t("Item", "वस्तु")} options={itemOptions} />
              <Select name="size" label={t("Size", "आकार")} options={sizeOptions} />
              <Select name="warmth" label={t("Warmth", "गर्माहट")} value={4} options={["1", "2", "3", "4", "5"]} />
              <label>{t("Quantity", "मात्रा")}<input type="number" name="qty" min="1" max="10000" defaultValue="10" required /></label>
            </div>
            <div>
              <Select name="priority" label={t("Priority", "प्राथमिकता")} options={priorityOptions} />
              <small className="mt-4">{hi ? `स्वतः आश्रय स्थल के मौसम से सामान्य, उच्च (≤${highMinC}°C), या गंभीर (≤${criticalMinC}°C) चुनता है।` : `Auto picks Normal, High (≤${highMinC}°C), or Critical (≤${criticalMinC}°C) from shelter weather.`}</small>
            </div>
            <label>{t("Notes (optional)", "टिप्पणी (वैकल्पिक)")}<textarea name="notes" rows={2} maxLength={500} placeholder={t("Urgency details or gate contact", "तात्कालिकता विवरण या गेट संपर्क")} /></label>
            <button className="primary" disabled={busy}>{t("Create request", "अनुरोध भेजें")}</button>
          </form>
        )}
      </article>

      <article>
        <div className="panel-header">
          <h2>
            {t("Current requests", "वर्तमान अनुरोध")}{" "}
            <span className="count-pill">{visibleNeeds.length}</span>
          </h2>
          <select aria-label={t("Sort requests", "अनुरोध क्रमबद्ध करें")} style={{ width: "auto", minWidth: 140 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as "priority" | "gap")}>
            <option value="priority">{t("Sort: Priority", "क्रम: प्राथमिकता")}</option>
            <option value="gap">{t("Sort: Gap", "क्रम: कमी")}</option>
          </select>
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder={t("Search shelter or request...", "आश्रय स्थल या अनुरोध खोजें...")} />
          <div className="tabs" role="tablist" aria-label={t("Need filter", "अनुरोध फ़िल्टर")}>
            {(
              [
                ["all", t("All", "सभी")],
                ["open", statusName("open")],
                ["paused", statusName("paused")],
                ["cancelled", statusName("cancelled")],
              ] as const
            ).map(([st, label]) => (
              <button key={st} type="button" role="tab" aria-selected={statusFilter === st} className={statusFilter === st ? "tab active" : "tab"} onClick={() => setStatusFilter(st)}>
                {label}
              </button>
            ))}
          </div>
        </FilterBar>

        <div className="stack-sm mt-12">
          {!visibleNeeds.length && <EmptyState title={t("No requests match this filter", "इस फ़िल्टर से कोई अनुरोध मेल नहीं खाता")} />}
          {visibleNeeds.map((n) => {
            const st = needState(n);
            const allowed = canManageNeed(n);
            const activeRuns = runs.filter((c) => c.need === n.id);
            return (
              <NeedSummaryCard key={n.id} s={s} n={n} weatherMap={weatherMap} weatherConfig={weatherConfig}
                actions={
                  <>
                    {activeRuns.length > 0 && <small>{activeRuns.map((c) => `${c.user} x ${c.qty} (${statusName(c.status)})`).join(" / ")}</small>}
                    <div className="row mt-4">
                      <button type="button" className="sm" onClick={() => setInspectedNeedId(n.id)}><Eye /> {t("Details", "विवरण")}</button>
                      {allowed && (st !== "cancelled" || privileged) && <button type="button" className="sm" disabled={busy} onClick={() => setEditingNeed(n)}><Edit3 /> {t("Edit need", "बदलें")}</button>}
                      {allowed && st === "open" && <button type="button" className="sm" disabled={busy} onClick={() => setNeedStatus(n.id, "paused")}>{busy && busyId === n.id ? t("Saving...", "सहेजा जा रहा है...") : t("Pause", "रोकें")}</button>}
                      {allowed && (st === "paused" || (st === "cancelled" && privileged)) && <button type="button" className="sm" disabled={busy} onClick={() => setNeedStatus(n.id, "open")}>{busy && busyId === n.id ? t("Saving...", "सहेजा जा रहा है...") : t("Reopen", "पुनः खोलें")}</button>}
                      {allowed && st !== "cancelled" && <button type="button" className="sm danger" disabled={busy} onClick={() => setCancelTarget(n)}>{t("Cancel", "रद्द करें")}</button>}
                      {allowed && <button type="button" className="sm" disabled={busy} onClick={() => setRotateTarget(n)}><RotateCw /> {t("Rotate PIN", "PIN बदलें")}</button>}
                      <HistoryButton onClick={() => setHistoryTarget(n)} />
                      {allowed && showDemoPin(n) && <small>{t("Demo PIN 2468", "डेमो PIN 2468")}</small>}
                    </div>
                  </>
                }
              />
            );
          })}
        </div>
      </article>

      {inspectedNeed && (
        <DetailInspector title={site(s, inspectedNeed.site)?.name || inspectedNeed.site} subtitle={hi ? `अनुरोध ${inspectedNeed.id}` : `Request ${inspectedNeed.id}`} onClose={() => setInspectedNeedId(null)}>
          <div className="meta-grid">
            <div><small>{t("Status", "स्थिति")}</small><StatusBadge label={statusName(needState(inspectedNeed))} tone={needState(inspectedNeed)} /></div>
            <div><small>{t("Priority", "प्राथमिकता")}</small><StatusBadge label={inspectedNeed.priority === "Auto" ? `${statusName("Auto")} · ${statusName(effectiveNeedPriority(s, inspectedNeed, weatherMap, weatherConfig))}` : statusName(inspectedNeed.priority)} tone={effectiveNeedPriority(s, inspectedNeed, weatherMap, weatherConfig)} /></div>
            <div><small>{t("Requested", "अनुरोधित")}</small><b>{inspectedNeed.qty} {itemName(inspectedNeed.item)}</b></div>
            <div><small>{t("Warmth", "गर्माहट")}</small><b>{inspectedNeed.warmth}+ ({sizeName(inspectedNeed.size)})</b></div>
            <div><small>{t("Delivered", "वितरित")}</small><b>{demand(s, inspectedNeed).delivered}</b></div>
            <div><small>{t("Shortage", "कमी")}</small><b>{demand(s, inspectedNeed).gap}</b></div>
          </div>
          {inspectedNeed.notes && <div><small>{t("Notes", "टिप्पणी")}</small><p className="mt-4">{inspectedNeed.notes}</p></div>}
          <div><h3>{t("Change history", "परिवर्तन इतिहास")}</h3><div className="mt-8"><HistoryList entries={inspectedNeed.history} /></div></div>
        </DetailInspector>
      )}
      {editingNeed && <NeedEditModal s={s} need={editingNeed} busy={busy} submit={submit} weatherMap={weatherMap} weatherConfig={weatherConfig} onClose={() => setEditingNeed(null)} />}
      {rotateTarget && (
        <ConfirmDialog
          title={t("Rotate shelter delivery PIN", "आश्रय स्थल डिलीवरी PIN बदलें")}
          description={hi ? `${site(s, rotateTarget.site)?.name || rotateTarget.site} (${rotateTarget.id}) के लिए नया PIN बनाएं? पुराना PIN तुरंत अमान्य हो जाएगा।` : `Generate a new delivery PIN for ${site(s, rotateTarget.site)?.name || rotateTarget.site} (${rotateTarget.id})? The current PIN will stop working immediately.`}
          confirmLabel={t("Rotate PIN", "PIN बदलें")}
          danger busy={busy} onCancel={() => setRotateTarget(null)}
          onConfirm={async () => { if (await submit("rotate", { need: rotateTarget.id })) setRotateTarget(null); }}
        />
      )}

      {cancelTarget && (
        <ConfirmDialog
          title={t("Cancel shelter request", "आश्रय स्थल अनुरोध रद्द करें")}
          description={
            hi
              ? `${site(s, cancelTarget.site)?.name || cancelTarget.site} पर ${itemName(cancelTarget.item)} अनुरोध रद्द करें? आने वाली डिलीवरी को पुनर्निर्देशन हेतु अधिशेष चिह्नित किया जाएगा।`
              : `Cancel ${cancelTarget.item} request at ${site(s, cancelTarget.site)?.name || cancelTarget.site}? Incoming deliveries will be marked surplus for redirection.`
          }
          confirmLabel={t("Cancel request", "अनुरोध रद्द करें")}
          danger
          requireReason="required"
          busy={busy}
          onCancel={() => setCancelTarget(null)}
          onConfirm={async (reason) => {
            if (await submit("need_status", { need: cancelTarget.id, status: "cancelled", reason })) {
              setCancelTarget(null);
            }
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={`${t("Request history", "अनुरोध इतिहास")} - ${historyTarget.id}`} entries={historyTarget.history} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
