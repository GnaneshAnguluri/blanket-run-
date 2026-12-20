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
  const a = demand(s, n);
  const st = needState(n);
  const resolved = effectiveNeedPriority(s, n);
  const badgeLabel =
    st !== "open"
      ? st
      : n.priority === "Auto"
        ? `Auto · ${resolved}`
        : n.priority;
  const badgeTone = st !== "open" ? st : resolved;
  const locationName = site(s, n.site)?.name || n.site;
  return (
    <section className="op-item">
      <div className="between">
        <b>{locationName}</b>
        <StatusBadge label={badgeLabel} tone={badgeTone} />
      </div>
      <small>
        {n.item} · {n.size} · Warmth {n.warmth}+ · {n.id}
      </small>
      {n.notes && <small>Notes: {n.notes}</small>}
      <div className="bar">
        <i style={{ width: (100 * a.delivered) / (n.qty || 1) + "%" }} />
        <i style={{ width: (100 * a.incoming) / (n.qty || 1) + "%" }} />
      </div>
      <small className="tabular">
        {a.delivered} delivered · {a.incoming} incoming · {a.gap} short of {n.qty}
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
  t,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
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
          <h2>{t("Post a request", "नई ज़रूरत")}</h2>
        </div>
        {!activeShelters.length ? (
          <EmptyState
            title="No active shelters assigned"
            description="Ask an administrator or coordinator to assign an active shelter to your account."
          />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = values(form);
              await submit(
                "need",
                {
                  ...f,
                  qty: Number(f.qty),
                  warmth: Number(f.warmth),
                  notes: String(f.notes || "").trim() || undefined,
                },
                form,
              );
            }}
          >
            <label>
              {t("Shelter", "आश्रय")}
              <select name="site" required>
                {activeShelters.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </select>
            </label>
            <div className="pair">
              <Select name="item" label={t("Item", "वस्तु")} options={Object.keys(weights)} />
              <Select name="size" label="Size" options={sizes} />
              <Select name="warmth" label={t("Warmth", "गर्माहट")} value={4} options={["1", "2", "3", "4", "5"]} />
              <label>{t("Quantity", "मात्रा")}<input type="number" name="qty" min="1" defaultValue="10" required /></label>
            </div>
            <div>
              <Select name="priority" label="Priority" options={priorityModes} />
              <small className="mt-4">
                Auto picks Normal, High (≤6°C), or Critical (≤4°C) from shelter weather.
              </small>
            </div>
            <label>Notes (optional)<textarea name="notes" rows={2} maxLength={500} placeholder="Urgency details or gate contact" /></label>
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
          <select aria-label="Sort requests" style={{ width: "auto", minWidth: 140 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as "priority" | "gap")}>
            <option value="priority">Sort: Priority</option>
            <option value="gap">Sort: Gap</option>
          </select>
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search shelter or request..." />
          <div className="tabs" role="tablist" aria-label="Need filter">
            {(["all", "open", "paused", "cancelled"] as const).map((st) => (
              <button key={st} type="button" role="tab" aria-selected={statusFilter === st} className={statusFilter === st ? "tab active" : "tab"} onClick={() => setStatusFilter(st)}>
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>
        </FilterBar>

        <div className="stack-sm mt-12">
          {!visibleNeeds.length && <EmptyState title="No requests match this filter" />}
          {visibleNeeds.map((n) => {
            const st = needState(n);
            const a = demand(s, n);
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
                      <small>{activeRuns.map((c) => `${c.user} x ${c.qty} (${c.status})`).join(" / ")}</small>
                    )}
                    <div className="row mt-4">
                      <button type="button" className="sm" onClick={() => setInspectedNeed(n)}>
                        <Eye /> Details
                      </button>
                      {allowed && (st !== "cancelled" || privileged) && (
                        <button type="button" className="sm" disabled={busy} onClick={() => setEditingNeed(n)}>
                          <Edit3 /> {t("Edit need", "बदलें")}
                        </button>
                      )}
                      {allowed && st === "open" && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("need_status", { need: n.id, status: "paused" })}>{busy ? "Saving..." : "Pause"}</button>
                      )}
                      {allowed && (st === "paused" || (st === "cancelled" && privileged)) && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("need_status", { need: n.id, status: "open" })}>{busy ? "Saving..." : "Reopen"}</button>
                      )}
                      {allowed && st !== "cancelled" && (
                        <button type="button" className="sm danger" disabled={busy} onClick={() => setCancelTarget(n)}>Cancel</button>
                      )}
                      {allowed && (
                        <button type="button" className="sm" disabled={busy} onClick={() => submit("rotate", { need: n.id })}>
                          <RotateCw /> Rotate PIN
                        </button>
                      )}
                      <HistoryButton onClick={() => setHistoryTarget(n)} />
                      {allowed && showDemoPin(n) && <small>Demo PIN 2468</small>}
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
          subtitle={`Request ${inspectedNeed.id}`}
          onClose={() => setInspectedNeed(null)}
        >
          <div className="meta-grid">
            <div><small>Status</small><StatusBadge label={needState(inspectedNeed)} /></div>
            <div>
              <small>Priority</small>
              <StatusBadge
                label={
                  inspectedNeed.priority === "Auto"
                    ? `Auto · ${effectiveNeedPriority(s, inspectedNeed)}`
                    : inspectedNeed.priority
                }
                tone={effectiveNeedPriority(s, inspectedNeed)}
              />
            </div>
            <div><small>Requested</small><b>{inspectedNeed.qty} {inspectedNeed.item}</b></div>
            <div><small>Warmth</small><b>{inspectedNeed.warmth}+ ({inspectedNeed.size})</b></div>
            <div><small>Delivered</small><b>{demand(s, inspectedNeed).delivered}</b></div>
            <div><small>Shortage</small><b>{demand(s, inspectedNeed).gap}</b></div>
          </div>
          {inspectedNeed.notes && (
            <div><small>Notes</small><p className="mt-4">{inspectedNeed.notes}</p></div>
          )}
          <div>
            <h3>Change history</h3>
            <div className="mt-8"><HistoryList entries={inspectedNeed.history} /></div>
          </div>
        </DetailInspector>
      )}

      {editingNeed && (
        <NeedEditModal s={s} need={editingNeed} busy={busy} submit={submit} onClose={() => setEditingNeed(null)} />
      )}

      {cancelTarget && (
        <ConfirmDialog
          title="Cancel shelter request"
          description={`Cancel ${cancelTarget.item} request at ${site(s, cancelTarget.site)?.name || cancelTarget.site}? Incoming deliveries will be marked surplus for redirection.`}
          confirmLabel="Cancel request"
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
        <HistoryDrawer title={`Request history - ${historyTarget.id}`} entries={historyTarget.history} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
