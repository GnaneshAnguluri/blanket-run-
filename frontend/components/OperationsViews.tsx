import React, { useMemo, useState } from "react";
import { Archive, Edit3, Printer, RotateCw } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  type HistoryEntry,
  type Lot,
  type Need,
  type Person,
  type State,
  active,
  clean,
  conditions,
  demand,
  isActiveLot,
  isActiveSite,
  needState,
  site,
  sizes,
  stock,
  urgency,
  userSiteIds,
  weights,
} from "../../packages/shared";
import { local } from "../api";
import type { SubmitFn } from "./AdminViews";
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  HistoryButton,
  HistoryDrawer,
  Modal,
  PhotoButton,
  Select,
  values,
} from "./Shared";

function GearFields({ t }: { t: (a: string, b: string) => string }) {
  return (
    <>
      <Select
        name="item"
        label={t("Item", "वस्तु")}
        options={Object.keys(weights)}
      />
      <Select name="size" label="Size" options={sizes} />
      <Select
        name="warmth"
        label={t("Warmth", "गर्माहट")}
        value={4}
        options={["1", "2", "3", "4", "5"]}
      />
      <label>
        {t("Quantity", "मात्रा")}
        <input type="number" name="qty" min="1" defaultValue="10" required />
      </label>
    </>
  );
}

export function IntakeView({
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
  const activePoints = useMemo(
    () =>
      s.sites.filter(
        (x) =>
          x.kind === "point" &&
          isActiveSite(x) &&
          (privileged || assigned.includes(x.id)),
      ),
    [s.sites, privileged, assigned],
  );

  const [intakeQty, setIntakeQty] = useState(10);
  const [bundleSize, setBundleSize] = useState(10);
  const [lotFilter, setLotFilter] = useState<"instock" | "active" | "archived">(
    "instock",
  );
  const [editingLot, setEditingLot] = useState<Lot | null>(null);
  const [archiveLot, setArchiveLot] = useState<Lot | null>(null);
  const [historyLot, setHistoryLot] = useState<{
    title: string;
    entries?: HistoryEntry[];
  } | null>(null);

  const bundleCount =
    intakeQty > 0 && bundleSize > 0 ? Math.ceil(intakeQty / bundleSize) : 0;
  const bundleInvalid = bundleCount < 1 || bundleCount > 60;

  const locationName = (id: string) => site(s, id)?.name || id;
  const canManageLot = (l: Lot) => privileged || assigned.includes(l.site);

  const visibleLots = useMemo(() => {
    if (lotFilter === "archived") {
      return s.lots.filter((l) => !isActiveLot(l));
    }
    if (lotFilter === "active") {
      return s.lots.filter((l) => isActiveLot(l));
    }
    return s.lots.filter((l) => isActiveLot(l) && stock(s, l).left > 0);
  }, [s, lotFilter]);

  return (
    <div className="grid two">
      <article>
        <h2>Log a donation</h2>
        {!activePoints.length ? (
          <EmptyState
            title="No active collection points assigned"
            description="Ask an administrator or coordinator to assign an active collection point to your account."
          />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (bundleInvalid) return;
              const form = e.currentTarget;
              const f = values(form);
              await submit(
                "intake",
                {
                  ...f,
                  qty: Number(f.qty),
                  bundle: Number(f.bundle),
                  warmth: Number(f.warmth),
                  source: String(f.source || "").trim() || undefined,
                  notes: String(f.notes || "").trim() || undefined,
                },
                form,
              );
              setIntakeQty(10);
              setBundleSize(10);
            }}
          >
            <label>
              Collection point
              <select name="site" required>
                {activePoints.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pair">
              <Select
                name="item"
                label={t("Item", "वस्तु")}
                options={Object.keys(weights)}
              />
              <Select name="size" label="Size" options={sizes} />
              <Select
                name="warmth"
                label={t("Warmth", "गर्माहट")}
                value={4}
                options={["1", "2", "3", "4", "5"]}
              />
              <label>
                {t("Quantity", "मात्रा")}
                <input
                  type="number"
                  name="qty"
                  min={1}
                  max={10000}
                  value={intakeQty}
                  onChange={(e) => setIntakeQty(Number(e.target.value))}
                  required
                />
              </label>
              <Select
                name="condition"
                label="Condition"
                options={conditions}
              />
              <label>
                Bundle size
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={bundleSize}
                  onChange={(e) => setBundleSize(Number(e.target.value))}
                  name="bundle"
                  required
                />
              </label>
            </div>
            <small className={bundleInvalid ? "text-danger" : ""}>
              {bundleInvalid
                ? "Adjust quantity or bundle size to create between 1 and 60 bundles."
                : `Creates ${bundleCount} bundle${bundleCount === 1 ? "" : "s"}`}
            </small>
            <div className="pair">
              <label>
                Source / drive (optional)
                <input
                  name="source"
                  maxLength={120}
                  placeholder="e.g. Neighborhood winter drive"
                />
              </label>
              <label>
                Notes (optional)
                <input name="notes" maxLength={500} placeholder="Handling note" />
              </label>
            </div>
            {!local && (
              <label>
                Optional photo (JPEG/PNG under 5 MB)
                <input name="photo" type="file" accept="image/*" />
              </label>
            )}
            <button className="primary" disabled={busy || bundleInvalid}>
              Create bundles
            </button>
          </form>
        )}
      </article>

      <article className="labels">
        <div className="between">
          <h2>
            Bag labels <span>{visibleLots.length}</span>
          </h2>
          <button type="button" onClick={() => print()}>
            <Printer /> Print
          </button>
        </div>
        <div className="tabs mt-12" role="tablist" aria-label="Lot filter">
          {(
            [
              ["instock", "In stock"],
              ["active", "All active"],
              ["archived", "Archived"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={lotFilter === id}
              className={lotFilter === id ? "tab active" : "tab"}
              onClick={() => setLotFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {!visibleLots.length && (
          <EmptyState title="No lots match this filter" />
        )}

        {visibleLots.map((l) => {
          const x = stock(s, l);
          const isArchived = !isActiveLot(l);
          const allowed = canManageLot(l);
          return (
            <section key={l.id}>
              <div className="between">
                <b>
                  {l.item} x {x.left}
                </b>
                <div className="row">
                  <Chip label={l.condition} />
                  {isArchived && <Chip label="archived" />}
                </div>
              </div>
              <p>
                {locationName(l.site)} | {l.size} | Warmth {l.warmth}
              </p>
              <small>
                {l.id} | {x.reserved} reserved | {x.moving} moving |{" "}
                {x.delivered} delivered (total {l.qty})
              </small>
              {(l.source || l.notes) && (
                <small>
                  {l.source ? `Source: ${l.source}` : ""}
                  {l.source && l.notes ? " | " : ""}
                  {l.notes ? `Notes: ${l.notes}` : ""}
                </small>
              )}
              <div className="row mt-12">
                <QRCodeSVG value={l.id} size={48} marginSize={2} />
                <PhotoButton photoKey={l.photo} title={`Lot ${l.id}`} />
                {allowed && !isArchived && l.condition === "Needs wash" && (
                  <button
                    type="button"
                    className="sm"
                    disabled={busy}
                    onClick={() => submit("wash", { lot: l.id })}
                  >
                    Mark washed
                  </button>
                )}
                {allowed && !isArchived && (
                  <button
                    type="button"
                    className="sm"
                    disabled={busy}
                    onClick={() => setEditingLot(l)}
                  >
                    <Edit3 /> Edit
                  </button>
                )}
                {allowed && !isArchived && x.incoming === 0 && (
                  <button
                    type="button"
                    className="sm danger"
                    disabled={busy}
                    onClick={() => setArchiveLot(l)}
                  >
                    <Archive /> Archive
                  </button>
                )}
                <HistoryButton
                  onClick={() =>
                    setHistoryLot({
                      title: `Lot history - ${l.id}`,
                      entries: l.history,
                    })
                  }
                />
              </div>
            </section>
          );
        })}
      </article>

      {editingLot && (
        <Modal
          title={`Correct lot - ${editingLot.id}`}
          onClose={() => setEditingLot(null)}
        >
          {(() => {
            const st = stock(s, editingLot);
            const hasIncoming = st.incoming > 0;
            return (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = values(e.currentTarget);
                  const reason = String(f.reason || "").trim();
                  if (!reason) return;
                  await submit("lot_update", {
                    lot: editingLot.id,
                    qty: Number(f.qty),
                    condition: f.condition,
                    size: f.size,
                    warmth: Number(f.warmth),
                    source: String(f.source || "").trim(),
                    notes: String(f.notes || "").trim(),
                    reason,
                  });
                  setEditingLot(null);
                }}
              >
                <div className="pair">
                  <label>
                    Quantity (min {st.used})
                    <input
                      name="qty"
                      type="number"
                      min={st.used}
                      max={10000}
                      defaultValue={editingLot.qty}
                      required
                    />
                  </label>
                  <Select
                    name="condition"
                    label="Condition"
                    value={editingLot.condition}
                    options={hasIncoming ? ["New", "Good"] : conditions}
                  />
                  <Select
                    name="size"
                    label="Size"
                    value={editingLot.size}
                    options={sizes}
                  />
                  <Select
                    name="warmth"
                    label="Warmth"
                    value={String(editingLot.warmth)}
                    options={["1", "2", "3", "4", "5"]}
                  />
                </div>
                <label>
                  Source
                  <input
                    name="source"
                    defaultValue={editingLot.source || ""}
                    maxLength={120}
                  />
                </label>
                <label>
                  Notes
                  <textarea
                    name="notes"
                    rows={2}
                    defaultValue={editingLot.notes || ""}
                    maxLength={500}
                  />
                </label>
                <label>
                  Correction reason (required)
                  <textarea
                    name="reason"
                    rows={2}
                    maxLength={300}
                    placeholder="Explain why this lot is being corrected"
                    required
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Save correction
                </button>
              </form>
            );
          })()}
        </Modal>
      )}

      {archiveLot && (
        <ConfirmDialog
          title={`Archive lot ${archiveLot.id}`}
          description={`Archive ${archiveLot.item} lot ${archiveLot.id}? Archived lots are excluded from matching and intake edits.`}
          confirmLabel="Archive lot"
          danger
          requireReason="required"
          busy={busy}
          onCancel={() => setArchiveLot(null)}
          onConfirm={async (reason) => {
            await submit("lot_archive", { lot: archiveLot.id, reason });
            setArchiveLot(null);
          }}
        />
      )}

      {historyLot && (
        <HistoryDrawer
          title={historyLot.title}
          entries={historyLot.entries}
          onClose={() => setHistoryLot(null)}
        />
      )}
    </div>
  );
}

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
  const locationName = site(s, n.site)?.name || n.site;
  return (
    <section>
      <div className="between">
        <b>{locationName}</b>
        <div className="row">
          <Chip label={st === "open" ? n.priority : st} />
        </div>
      </div>
      <p>
        {n.item} | {n.size} | Warmth {n.warmth}+
      </p>
      {n.notes && <small>Notes: {n.notes}</small>}
      <div className="bar">
        <i style={{ width: (100 * a.delivered) / (n.qty || 1) + "%" }} />
        <i style={{ width: (100 * a.incoming) / (n.qty || 1) + "%" }} />
      </div>
      <small>
        {a.delivered} delivered | {a.incoming} incoming | {a.gap} short of{" "}
        {n.qty}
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

  const [statusFilter, setStatusFilter] = useState<
    "all" | "open" | "paused" | "cancelled"
  >("all");
  const [editingNeed, setEditingNeed] = useState<Need | null>(null);
  const [editPreview, setEditPreview] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<Need | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Need | null>(null);

  const runs = useMemo(() => s.claims.filter(active), [s.claims]);
  const visibleNeeds = useMemo(
    () =>
      s.needs.filter((n) => {
        if (statusFilter === "all") return true;
        return needState(n) === statusFilter;
      }),
    [s.needs, statusFilter],
  );

  const canManageNeed = (n: Need) => privileged || assigned.includes(n.site);
  const showDemoPin = (n: Need) =>
    (local || person.scope === "demo#south_delhi") &&
    n.id.startsWith("N") &&
    !(
      n.history?.some(
        (h) => h.action === "rotate_pin" || h.action === "rotate",
      )
    );

  return (
    <div className="grid two">
      <article>
        <h2>{t("Post a request", "नई ज़रूरत")}</h2>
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
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pair">
              <GearFields t={t} />
            </div>
            <Select name="priority" label="Priority" options={urgency} />
            <label>
              Notes (optional)
              <textarea
                name="notes"
                rows={2}
                maxLength={500}
                placeholder="Urgency details or gate contact"
              />
            </label>
            <button className="primary" disabled={busy}>
              {t("Create request", "अनुरोध भेजें")}
            </button>
          </form>
        )}
      </article>

      <article>
        <div className="between">
          <h2>
            {t("Current requests", "वर्तमान अनुरोध")}{" "}
            <span>{visibleNeeds.length}</span>
          </h2>
        </div>
        <div className="tabs mt-12" role="tablist" aria-label="Need filter">
          {(["all", "open", "paused", "cancelled"] as const).map((st) => (
            <button
              key={st}
              type="button"
              role="tab"
              aria-selected={statusFilter === st}
              className={statusFilter === st ? "tab active" : "tab"}
              onClick={() => setStatusFilter(st)}
            >
              {st[0].toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>

        {!visibleNeeds.length && (
          <EmptyState title="No requests match this filter" />
        )}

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
                allowed && (
                  <>
                    {activeRuns.length > 0 && (
                      <small className="mt-8">
                        {activeRuns
                          .map((c) => `${c.user} x ${c.qty} (${c.status})`)
                          .join(" / ")}
                      </small>
                    )}
                    <div className="row mt-12">
                      {(st !== "cancelled" || privileged) && (
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() => {
                            setEditPreview(a.extra);
                            setEditingNeed(n);
                          }}
                        >
                          <Edit3 /> {t("Edit need", "बदलें")}
                        </button>
                      )}
                      {st === "open" && (
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() =>
                            submit("need_status", {
                              need: n.id,
                              status: "paused",
                            })
                          }
                        >
                          Pause
                        </button>
                      )}
                      {st === "paused" && (
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() =>
                            submit("need_status", {
                              need: n.id,
                              status: "open",
                            })
                          }
                        >
                          Reopen
                        </button>
                      )}
                      {st === "cancelled" && privileged && (
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() =>
                            submit("need_status", {
                              need: n.id,
                              status: "open",
                            })
                          }
                        >
                          Reopen
                        </button>
                      )}
                      {st !== "cancelled" && (
                        <button
                          type="button"
                          className="sm danger"
                          disabled={busy}
                          onClick={() => setCancelTarget(n)}
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        className="sm"
                        disabled={busy}
                        onClick={() => submit("rotate", { need: n.id })}
                      >
                        <RotateCw /> Rotate PIN
                      </button>
                      <HistoryButton onClick={() => setHistoryTarget(n)} />
                      {showDemoPin(n) && <small>Demo PIN 2468</small>}
                    </div>
                  </>
                )
              }
            />
          );
        })}
      </article>

      {editingNeed && (
        <Modal
          title={`${site(s, editingNeed.site)?.name || editingNeed.site} - ${editingNeed.item}`}
          onClose={() => setEditingNeed(null)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = values(e.currentTarget);
              await submit("edit", {
                need: editingNeed.id,
                qty: Number(f.qty),
                priority: f.priority,
                open: f.open === "on",
                notes: String(f.notes || "").trim(),
                reason: String(f.reason || "").trim() || undefined,
              });
              setEditingNeed(null);
            }}
            onChange={(e) => {
              const f = values(e.currentTarget);
              const a = demand(s, editingNeed);
              setEditPreview(
                Math.max(
                  0,
                  a.incoming -
                    (f.open === "on"
                      ? Math.max(0, Number(f.qty) - a.delivered)
                      : 0),
                ),
              );
            }}
          >
            <label>
              Required total
              <input
                type="number"
                min={0}
                max={10000}
                name="qty"
                defaultValue={editingNeed.qty}
                required
              />
            </label>
            <Select
              name="priority"
              label="Priority"
              value={editingNeed.priority}
              options={urgency}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                name="open"
                defaultChecked={editingNeed.open}
              />
              <span>Intake open</span>
            </label>
            <label>
              Notes
              <textarea
                name="notes"
                rows={2}
                defaultValue={editingNeed.notes || ""}
                maxLength={500}
              />
            </label>
            <label>
              Reason (optional)
              <input name="reason" maxLength={300} />
            </label>
            <p>{editPreview} incoming items will need redirection</p>
            <button className="primary" disabled={busy}>
              Save need
            </button>
          </form>
        </Modal>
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
            await submit("need_status", {
              need: cancelTarget.id,
              status: "cancelled",
              reason,
            });
            setCancelTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer
          title={`Request history - ${historyTarget.id}`}
          entries={historyTarget.history}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}

export function AnalyticsView({ s }: { s: State }) {
  const deliveredClaims = useMemo(
    () => s.claims.filter((c) => c.status === "Delivered"),
    [s.claims],
  );
  const locationName = (id: string) => site(s, id)?.name || id;

  const siteSummary = useMemo(() => {
    const counts = {
      pointActive: 0,
      pointInactive: 0,
      pointArchived: 0,
      shelterActive: 0,
      shelterInactive: 0,
      shelterArchived: 0,
    };
    for (const st of s.sites) {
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
  }, [s.sites]);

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
    for (const l of s.lots) {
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
  }, [s]);

  return (
    <div className="stack">
      <div className="grid two">
        <article>
          <h2>Site status summary</h2>
          <div className="meta-grid mt-12">
            <div>
              <small>Points active</small>
              <b>{siteSummary.pointActive}</b>
            </div>
            <div>
              <small>Points inactive / archived</small>
              <b>
                {siteSummary.pointInactive} / {siteSummary.pointArchived}
              </b>
            </div>
            <div>
              <small>Shelters active</small>
              <b>{siteSummary.shelterActive}</b>
            </div>
            <div>
              <small>Shelters inactive / archived</small>
              <b>
                {siteSummary.shelterInactive} / {siteSummary.shelterArchived}
              </b>
            </div>
          </div>
        </article>

        <article>
          <h2>Lot status breakdown</h2>
          <div className="meta-grid mt-12">
            <div>
              <small>Active clean stock</small>
              <b>
                {lotBreakdown.cleanLeft} units ({lotBreakdown.cleanLots}{" "}
                {lotBreakdown.cleanLots === 1 ? "lot" : "lots"})
              </b>
            </div>
            <div>
              <small>Needs wash</small>
              <b>
                {lotBreakdown.washUnits} units ({lotBreakdown.washLots}{" "}
                {lotBreakdown.washLots === 1 ? "lot" : "lots"})
              </b>
            </div>
            <div>
              <small>Damaged</small>
              <b>
                {lotBreakdown.damagedUnits} units ({lotBreakdown.damagedLots}{" "}
                {lotBreakdown.damagedLots === 1 ? "lot" : "lots"})
              </b>
            </div>
            <div>
              <small>Archived lots</small>
              <b>
                {lotBreakdown.archivedUnits} units ({lotBreakdown.archivedLots}{" "}
                {lotBreakdown.archivedLots === 1 ? "lot" : "lots"})
              </b>
            </div>
          </div>
        </article>
      </div>

      <article>
        <h2>
          Handover records <span>{deliveredClaims.length}</span>
        </h2>
        {!deliveredClaims.length ? (
          <EmptyState title="No completed handovers yet" />
        ) : (
          deliveredClaims.map((c) => {
            const need = s.needs.find((n) => n.id === c.need);
            const dest = need ? locationName(need.site) : c.need;
            return (
              <section key={c.id}>
                <div className="between">
                  <b>
                    {c.user} | {c.qty} items | {dest}
                  </b>
                  <Chip label="Delivered" />
                </div>
                <p>
                  {Math.round(((c.done || c.created) - c.created) / 60000)} min
                  from claim to delivery
                </p>
                <PhotoButton
                  photoKey={c.photo}
                  title={`Delivery ${c.id}`}
                />
              </section>
            );
          })
        )}
      </article>

      <article>
        <h2>Unmet needs by ward</h2>
        {s.sites
          .filter((x) => x.kind === "shelter")
          .map((x) => {
            const shelterNeeds = s.needs.filter((n) => n.site === x.id);
            return (
              <section key={x.id}>
                <div className="between">
                  <b>
                    {x.ward} | {x.name}
                  </b>
                  <Chip label={x.status ?? "active"} />
                </div>
                {shelterNeeds.length ? (
                  shelterNeeds.map((n) => (
                    <NeedSummaryCard key={n.id} s={s} n={n} />
                  ))
                ) : (
                  <small>No requests logged</small>
                )}
              </section>
            );
          })}
      </article>
    </div>
  );
}
