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
import { local } from "../api";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { ConfirmDialog, DetailInspector, EmptyState, FilterBar, HistoryButton, HistoryDrawer, HistoryList, SearchInput, Select, StatusBadge, values } from "./Shared";
import { NeedEditModal } from "./NeedEditModal";

export function NeedSummaryCard({
  s,
  n,
  actions,
}: {
  s: State;
  n: Need;
  actions?: React.ReactNode;
}) {
  const { t, hi, itemName, sizeName, statusName } = useI18n();
  const a = demand(s, n);
  const st = needState(n);
  const resolved = effectiveNeedPriority(s, n);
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
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
  const { t, hi, itemName, sizeName, statusName } = useI18n();
  const privileged = person.role === "admin" || person.role === "coordinator";
  const assigned = userSiteIds(person);
  const activeShelters = useMemo(
    () =>
      s.sites.filter(
        (x) =>
          x.kind === "shelter" &&
          isActiveSite(x) &&
          (privileged || assigned.includes(x.id)),
      ),
    [s.sites, privileged, assigned],
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "paused" | "cancelled">("all");
  const [sortBy, setSortBy] = useState<"priority" | "gap">("priority");
  const [editingNeed, setEditingNeed] = useState<Need | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Need | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Need | null>(null);
  const [inspectedNeed, setInspectedNeed] = useState<Need | null>(null);

  const runs = useMemo(() => s.claims.filter(active), [s.claims]);
  const prioRank: Record<string, number> = { Critical: 3, High: 2, Normal: 1 };

  const itemOptions = useMemo(
    () => Object.keys(weights).map((k) => ({ value: k, label: itemName(k) })),
    [itemName],
  );
  const sizeOptions = useMemo(
    () => sizes.map((k) => ({ value: k, label: sizeName(k) })),
    [sizeName],
  );
  const priorityOptions = useMemo(
    () => priorityModes.map((k) => ({ value: k, label: statusName(k) })),
    [statusName],
  );

  const visibleNeeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return s.needs
      .filter((n) => {
        if (statusFilter !== "all" && needState(n) !== statusFilter) return false;
        if (!q) return true;
        const shName = site(s, n.site)?.name || n.site;
        const resolved = effectiveNeedPriority(s, n);
        return [n.id, shName, n.item, n.priority, resolved, n.notes || ""].join(" ").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortBy === "gap") return demand(s, b).gap - demand(s, a).gap;
        const pa = effectiveNeedPriority(s, a);
        const pb = effectiveNeedPriority(s, b);
        return (prioRank[pb] || 0) - (prioRank[pa] || 0) || demand(s, b).gap - demand(s, a).gap;
      });
  }, [s, statusFilter, search, sortBy]);

  const canManageNeed = (n: Need) => privileged || assigned.includes(n.site);
  const showDemoPin = (n: Need) =>
    (local || person.scope === "demo#south_delhi") &&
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
              <label>{t("Quantity", "मात्रा")}<input type="number" name="qty" min="1" defaultValue="10" required /></label>
            </div>
            <div>
              <Select name="priority" label={t("Priority", "प्राथमिकता")} options={priorityOptions} />
              <small className="mt-4">{t("Auto picks Normal, High (≤6°C), or Critical (≤4°C) from shelter weather.", "स्वतः आश्रय स्थल के मौसम से सामान्य, उच्च (≤6°C), या गंभीर (≤4°C) चुनता है।")}</small>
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
              <NeedSummaryCard
                key={n.id}
                s={s}
                n={n}
                actions={
                  <>
                    {activeRuns.length > 0 && (
                      <small>{activeRuns.map((c) => `${c.user} x ${c.qty} (${statusName(c.status)})`).join(" / ")}</small>
                    )}
                    <div className="row mt-4">
                      <button type="button" className="sm" onClick={() => setInspectedNeed(n)}>
                        <Eye /> {t("Details", "विवरण")}
                      </button>
                      {allowed && (st !== "cancelled" || privileged) && (
                        <button type="button" className="sm" disabled={busy} onClick={() => setEditingNeed(n)}>
                          <Edit3 /> {t("Edit need", "बदलें")}
                        </button>
                      )}
                      {allowed && st === "open" && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("need_status", { need: n.id, status: "paused" })}>
                          {busy ? t("Saving...", "सहेजा जा रहा है...") : t("Pause", "रोकें")}
                        </button>
                      )}
                      {allowed && (st === "paused" || (st === "cancelled" && privileged)) && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("need_status", { need: n.id, status: "open" })}>
                          {busy ? t("Saving...", "सहेजा जा रहा है...") : t("Reopen", "पुनः खोलें")}
                        </button>
                      )}
                      {allowed && st !== "cancelled" && (
                        <button type="button" className="sm danger" disabled={busy} onClick={() => setCancelTarget(n)}>
                          {t("Cancel", "रद्द करें")}
                        </button>
                      )}
                      {allowed && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("rotate", { need: n.id })}>
                          <RotateCw /> {t("Rotate PIN", "PIN बदलें")}
                        </button>
                      )}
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
        <DetailInspector
          title={site(s, inspectedNeed.site)?.name || inspectedNeed.site}
          subtitle={hi ? `अनुरोध ${inspectedNeed.id}` : `Request ${inspectedNeed.id}`}
          onClose={() => setInspectedNeed(null)}
        >
          <div className="meta-grid">
            <div><small>{t("Status", "स्थिति")}</small><StatusBadge label={statusName(needState(inspectedNeed))} tone={needState(inspectedNeed)} /></div>
            <div>
              <small>{t("Priority", "प्राथमिकता")}</small>
              <StatusBadge
                label={
                  inspectedNeed.priority === "Auto"
                    ? `${statusName("Auto")} · ${statusName(effectiveNeedPriority(s, inspectedNeed))}`
                    : statusName(inspectedNeed.priority)
                }
                tone={effectiveNeedPriority(s, inspectedNeed)}
              />
            </div>
            <div><small>{t("Requested", "अनुरोधित")}</small><b>{inspectedNeed.qty} {itemName(inspectedNeed.item)}</b></div>
            <div><small>{t("Warmth", "गर्माहट")}</small><b>{inspectedNeed.warmth}+ ({sizeName(inspectedNeed.size)})</b></div>
            <div><small>{t("Delivered", "वितरित")}</small><b>{demand(s, inspectedNeed).delivered}</b></div>
            <div><small>{t("Shortage", "कमी")}</small><b>{demand(s, inspectedNeed).gap}</b></div>
          </div>
          {inspectedNeed.notes && (
            <div><small>{t("Notes", "टिप्पणी")}</small><p className="mt-4">{inspectedNeed.notes}</p></div>
          )}
          <div>
            <h3>{t("Change history", "परिवर्तन इतिहास")}</h3>
            <div className="mt-8"><HistoryList entries={inspectedNeed.history} /></div>
          </div>
        </DetailInspector>
      )}

      {editingNeed && (
        <NeedEditModal s={s} need={editingNeed} busy={busy} submit={submit} onClose={() => setEditingNeed(null)} />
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
            await submit("need_status", { need: cancelTarget.id, status: "cancelled", reason });
            setCancelTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={`${t("Request history", "अनुरोध इतिहास")} - ${historyTarget.id}`} entries={historyTarget.history} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
