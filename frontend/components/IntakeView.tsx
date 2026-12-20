import React, { useMemo, useState } from "react";
import { Archive, Edit3, Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  type HistoryEntry,
  type Lot,
  type Person,
  type State,
  conditions,
  isActiveLot,
  isActiveSite,
  site,
  sizes,
  stock,
  userSiteIds,
  weights,
} from "../../packages/shared";
import { local } from "../api";
import type { SubmitFn } from "./AdminViews";
import { ConfirmDialog, EmptyState, FilterBar, HistoryButton, HistoryDrawer, PhotoButton, SearchInput, Select, StatusBadge, values } from "./Shared";
import { LotEditModal } from "./LotEditModal";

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
  const [search, setSearch] = useState("");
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
    const q = search.trim().toLowerCase();
    return s.lots.filter((l) => {
      if (lotFilter === "archived" && isActiveLot(l)) return false;
      if (lotFilter === "active" && !isActiveLot(l)) return false;
      if (lotFilter === "instock" && (!isActiveLot(l) || stock(s, l).left <= 0)) {
        return false;
      }
      if (!q) return true;
      return [l.id, l.item, l.size, l.condition, locationName(l.site), l.source || ""]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [s, lotFilter, search]);

  return (
    <div className="grid two">
      <article className="no-print">
        <div className="panel-header">
          <h2>Log a donation</h2>
        </div>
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
              <Select name="item" label={t("Item", "वस्तु")} options={Object.keys(weights)} />
              <Select name="size" label="Size" options={sizes} />
              <Select name="warmth" label={t("Warmth", "गर्माहट")} value={4} options={["1", "2", "3", "4", "5"]} />
              <label>
                {t("Quantity", "मात्रा")}
                <input type="number" name="qty" min={1} max={10000} value={intakeQty} onChange={(e) => setIntakeQty(Number(e.target.value))} required />
              </label>
              <Select name="condition" label="Condition" options={conditions} />
              <label>
                Bundle size
                <input type="number" min={1} max={10000} value={bundleSize} onChange={(e) => setBundleSize(Number(e.target.value))} name="bundle" required />
              </label>
            </div>
            <small className={bundleInvalid ? "text-danger" : ""}>
              {bundleInvalid
                ? "Adjust quantity or bundle size to create between 1 and 60 bundles."
                : `Creates ${bundleCount} bundle${bundleCount === 1 ? "" : "s"}`}
            </small>
            <div className="pair">
              <label>Source / drive (optional)<input name="source" maxLength={120} placeholder="Neighborhood winter drive" /></label>
              <label>Notes (optional)<input name="notes" maxLength={500} placeholder="Handling note" /></label>
            </div>
            {!local && (
              <label>Optional photo (JPEG/PNG under 5 MB)<input name="photo" type="file" accept="image/*" /></label>
            )}
            <button className="primary" disabled={busy || bundleInvalid}>
              Create bundles
            </button>
          </form>
        )}
      </article>

      <article className="labels">
        <div className="panel-header">
          <h2>
            Inventory & bag labels <span className="count-pill">{visibleLots.length}</span>
          </h2>
          <button type="button" className="no-print" onClick={() => print()}>
            <Printer /> Print
          </button>
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search lots..." />
          <div className="tabs" role="tablist" aria-label="Lot filter">
            {(
              [
                ["instock", "In stock"],
                ["active", "All active"],
                ["archived", "Archived"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={lotFilter === id} className={lotFilter === id ? "tab active" : "tab"} onClick={() => setLotFilter(id)}>
                {label}
              </button>
            ))}
          </div>
        </FilterBar>

        <div className="stack-sm mt-12">
          {!visibleLots.length && <EmptyState title="No lots match this filter" />}
          {visibleLots.map((l) => {
            const x = stock(s, l);
            const isArchived = !isActiveLot(l);
            const allowed = canManageLot(l);
            return (
              <section className="op-item" key={l.id}>
                <div className="between">
                  <b>
                    {l.item} x {x.left}
                  </b>
                  <div className="row">
                    <StatusBadge label={l.condition} />
                    {isArchived && <StatusBadge label="archived" />}
                  </div>
                </div>
                <small>
                  {locationName(l.site)} · {l.size} · Warmth {l.warmth} · {l.id}
                </small>
                <small className="tabular">
                  {x.reserved} reserved · {x.moving} moving · {x.delivered} delivered (total {l.qty})
                </small>
                {(l.source || l.notes) && (
                  <small>
                    {l.source ? `Source: ${l.source}` : ""}
                    {l.source && l.notes ? " · " : ""}
                    {l.notes ? `Notes: ${l.notes}` : ""}
                  </small>
                )}
                <div className="row mt-4">
                  <QRCodeSVG value={l.id} size={44} marginSize={2} />
                  <PhotoButton photoKey={l.photo} title={`Lot ${l.id}`} />
                  {allowed && !isArchived && l.condition === "Needs wash" && (
                    <button type="button" className="sm" disabled={busy} onClick={() => submit("wash", { lot: l.id })}>
                      Mark washed
                    </button>
                  )}
                  {allowed && !isArchived && (
                    <button type="button" className="sm no-print" disabled={busy} onClick={() => setEditingLot(l)}>
                      <Edit3 /> Edit
                    </button>
                  )}
                  {allowed && !isArchived && x.incoming === 0 && (
                    <button type="button" className="sm danger no-print" disabled={busy} onClick={() => setArchiveLot(l)}>
                      <Archive /> Archive
                    </button>
                  )}
                  <span className="no-print">
                    <HistoryButton onClick={() => setHistoryLot({ title: `Lot history - ${l.id}`, entries: l.history })} />
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      </article>

      {editingLot && (
        <LotEditModal s={s} lot={editingLot} busy={busy} submit={submit} onClose={() => setEditingLot(null)} />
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
        <HistoryDrawer title={historyLot.title} entries={historyLot.entries} onClose={() => setHistoryLot(null)} />
      )}
    </div>
  );
}
