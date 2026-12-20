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
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { ConfirmDialog, EmptyState, FilterBar, HistoryButton, HistoryDrawer, PhotoButton, SearchInput, Select, StatusBadge, values } from "./Shared";
import { LotEditModal } from "./LotEditModal";

export function IntakeView({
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
  const sites = useMemo(() => (Array.isArray(s.sites) ? s.sites : []), [s.sites]);
  const lots = useMemo(() => (Array.isArray(s.lots) ? s.lots : []), [s.lots]);
  const activePoints = useMemo(
    () =>
      sites.filter(
        (x) =>
          x.kind === "point" &&
          isActiveSite(x) &&
          (privileged || assigned.includes(x.id)),
      ),
    [sites, privileged, assigned],
  );

  const [intakeQty, setIntakeQty] = useState("10");
  const [bundleSize, setBundleSize] = useState("10");
  const [search, setSearch] = useState("");
  const [lotFilter, setLotFilter] = useState<"instock" | "active" | "archived">(
    "instock",
  );
  const [editingLotId, setEditingLotId] = useState<string | null>(null);
  const [archiveLot, setArchiveLot] = useState<Lot | null>(null);
  const [historyLot, setHistoryLot] = useState<{
    title: string;
    entries?: HistoryEntry[];
  } | null>(null);

  const editingLot = useMemo(
    () => (editingLotId ? lots.find((l) => l.id === editingLotId) ?? null : null),
    [editingLotId, lots],
  );

  const qtyNum = intakeQty.trim() === "" ? NaN : Number(intakeQty);
  const bundleNum = bundleSize.trim() === "" ? NaN : Number(bundleSize);
  const bundleCount =
    Number.isFinite(qtyNum) && qtyNum > 0 && Number.isFinite(bundleNum) && bundleNum > 0
      ? Math.ceil(qtyNum / bundleNum)
      : 0;
  const bundleInvalid = bundleCount < 1 || bundleCount > 60;

  const locationName = (id: string) => site(s, id)?.name || id;
  const canManageLot = (l: Lot) => privileged || assigned.includes(l.site);

  const itemOptions = useMemo(
    () => Object.keys(weights).map((k) => ({ value: k, label: itemName(k) })),
    [itemName],
  );
  const sizeOptions = useMemo(
    () => sizes.map((k) => ({ value: k, label: sizeName(k) })),
    [sizeName],
  );
  const conditionOptions = useMemo(
    () => conditions.map((k) => ({ value: k, label: statusName(k) })),
    [statusName],
  );

  const visibleLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lots.filter((l) => {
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
  }, [s, lots, lotFilter, search]);

  return (
    <div className="grid two">
      <article className="no-print">
        <div className="panel-header">
          <h2>{t("Log a donation", "दान दर्ज करें")}</h2>
        </div>
        {!activePoints.length ? (
          <EmptyState
            title={t("No active collection points assigned", "कोई सक्रिय संग्रह केंद्र निर्दिष्ट नहीं है")}
            description={t(
              "Ask an administrator or coordinator to assign an active collection point to your account.",
              "किसी प्रशासक या समन्वयक से अपने खाते में एक सक्रिय संग्रह केंद्र जोड़ने के लिए कहें।",
            )}
          />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (bundleInvalid) return;
              const form = e.currentTarget;
              const f = values(form);
              const ok = await submit(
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
              if (ok) {
                setIntakeQty("10");
                setBundleSize("10");
              }
            }}
          >
            <label>
              {t("Collection point", "संग्रह केंद्र")}
              <select name="site" required>
                {activePoints.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="pair">
              <Select name="item" label={t("Item", "वस्तु")} options={itemOptions} />
              <Select name="size" label={t("Size", "आकार")} options={sizeOptions} />
              <Select name="warmth" label={t("Warmth", "गर्माहट")} value={4} options={["1", "2", "3", "4", "5"]} />
              <label>
                {t("Quantity", "मात्रा")}
                <input type="number" name="qty" min={1} max={10000} value={intakeQty} onChange={(e) => setIntakeQty(e.target.value)} required />
              </label>
              <Select name="condition" label={t("Condition", "स्थिति")} options={conditionOptions} />
              <label>
                {t("Bundle size", "बंडल आकार")}
                <input type="number" min={1} max={10000} value={bundleSize} onChange={(e) => setBundleSize(e.target.value)} name="bundle" required />
              </label>
            </div>
            <small className={bundleInvalid ? "text-danger" : ""}>
              {bundleInvalid
                ? t(
                    "Adjust quantity or bundle size to create between 1 and 60 bundles.",
                    "1 से 60 बंडल बनाने के लिए मात्रा या बंडल आकार समायोजित करें।",
                  )
                : hi
                  ? `${bundleCount} बंडल बनेंगे`
                  : `Creates ${bundleCount} bundle${bundleCount === 1 ? "" : "s"}`}
            </small>
            <div className="pair">
              <label>
                {t("Source / drive (optional)", "स्रोत / अभियान (वैकल्पिक)")}
                <input name="source" maxLength={120} placeholder={t("Neighborhood winter drive", "मोहल्ला सर्दी अभियान")} />
              </label>
              <label>
                {t("Notes (optional)", "टिप्पणी (वैकल्पिक)")}
                <input name="notes" maxLength={500} placeholder={t("Handling note", "संभालने की टिप्पणी")} />
              </label>
            </div>
            {!local && (
              <label>
                {t("Optional photo (JPEG/PNG/WebP under 5 MB)", "वैकल्पिक फ़ोटो (5 MB से कम JPEG/PNG/WebP)")}
                <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
              </label>
            )}
            <button className="primary" disabled={busy || bundleInvalid}>
              {t("Create bundles", "बंडल बनाएँ")}
            </button>
          </form>
        )}
      </article>

      <article className="labels">
        <div className="panel-header">
          <h2>
            {t("Inventory & bag labels", "भंडार और बैग लेबल")}{" "}
            <span className="count-pill">{visibleLots.length}</span>
          </h2>
          <button type="button" className="no-print" onClick={() => print()}>
            <Printer /> {t("Print", "प्रिंट करें")}
          </button>
        </div>

        <FilterBar>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t("Search lots...", "लॉट खोजें...")}
          />
          <div className="tabs" role="tablist" aria-label={t("Lot filter", "लॉट फ़िल्टर")}>
            {(
              [
                ["instock", t("In stock", "उपलब्ध भंडार")],
                ["active", t("All active", "सभी सक्रिय")],
                ["archived", t("Archived", "संग्रहीत")],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={lotFilter === id} className={lotFilter === id ? "tab active" : "tab"} onClick={() => setLotFilter(id)}>
                {label}
              </button>
            ))}
          </div>
        </FilterBar>

        <div className="stack-sm mt-12">
          {!visibleLots.length && (
            <EmptyState title={t("No lots match this filter", "इस फ़िल्टर से कोई लॉट मेल नहीं खाता")} />
          )}
          {visibleLots.map((l) => {
            const x = stock(s, l);
            const isArchived = !isActiveLot(l);
            const allowed = canManageLot(l);
            return (
              <section className="op-item" key={l.id}>
                <div className="between">
                  <b>
                    {itemName(l.item)} x {x.left}
                  </b>
                  <div className="row">
                    <StatusBadge label={statusName(l.condition)} tone={l.condition} />
                    {isArchived && <StatusBadge label={statusName("archived")} tone="archived" />}
                  </div>
                </div>
                <small>
                  {locationName(l.site)} · {sizeName(l.size)} · {t("Warmth", "गर्माहट")} {l.warmth} · {l.id}
                </small>
                <small className="tabular">
                  {hi
                    ? `${x.reserved} आरक्षित · ${x.moving} मार्ग में · ${x.delivered} वितरित (कुल ${l.qty})`
                    : `${x.reserved} reserved · ${x.moving} moving · ${x.delivered} delivered (total ${l.qty})`}
                </small>
                {(l.source || l.notes) && (
                  <small>
                    {l.source ? `${t("Source", "स्रोत")}: ${l.source}` : ""}
                    {l.source && l.notes ? " · " : ""}
                    {l.notes ? `${t("Notes", "टिप्पणी")}: ${l.notes}` : ""}
                  </small>
                )}
                <div className="row mt-4">
                  <QRCodeSVG
                    value={l.id}
                    size={44}
                    marginSize={2}
                    aria-label={t(`QR code for lot ${l.id}`, `लॉट ${l.id} के लिए QR कोड`)}
                  />
                  <PhotoButton photoKey={l.photo} title={`${t("Lot", "लॉट")} ${l.id}`} />
                  {allowed && !isArchived && l.condition === "Needs wash" && (
                    <button type="button" className="sm" disabled={busy} onClick={() => submit("wash", { lot: l.id })}>
                      {t("Mark washed", "धोया गया चिह्नित करें")}
                    </button>
                  )}
                  {allowed && !isArchived && (
                    <button type="button" className="sm no-print" disabled={busy} onClick={() => setEditingLotId(l.id)}>
                      <Edit3 /> {t("Edit", "संपादित करें")}
                    </button>
                  )}
                  {allowed && !isArchived && x.incoming === 0 && (
                    <button type="button" className="sm danger no-print" disabled={busy} onClick={() => setArchiveLot(l)}>
                      <Archive /> {t("Archive", "संग्रहीत करें")}
                    </button>
                  )}
                  <span className="no-print">
                    <HistoryButton onClick={() => setHistoryLot({ title: `${t("Lot history", "लॉट इतिहास")} - ${l.id}`, entries: l.history })} />
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      </article>

      {editingLot && (
        <LotEditModal s={s} lot={editingLot} busy={busy} submit={submit} onClose={() => setEditingLotId(null)} />
      )}

      {archiveLot && (
        <ConfirmDialog
          title={hi ? `लॉट ${archiveLot.id} संग्रहीत करें` : `Archive lot ${archiveLot.id}`}
          description={
            hi
              ? `${itemName(archiveLot.item)} लॉट ${archiveLot.id} संग्रहीत करें? संग्रहीत लॉट मिलान और संपादन से बाहर रखे जाते हैं।`
              : `Archive ${archiveLot.item} lot ${archiveLot.id}? Archived lots are excluded from matching and intake edits.`
          }
          confirmLabel={t("Archive lot", "लॉट संग्रहीत करें")}
          danger
          requireReason="required"
          busy={busy}
          onCancel={() => setArchiveLot(null)}
          onConfirm={async (reason) => {
            if (await submit("lot_archive", { lot: archiveLot.id, reason })) {
              setArchiveLot(null);
            }
          }}
        />
      )}

      {historyLot && (
        <HistoryDrawer title={historyLot.title} entries={historyLot.entries} onClose={() => setHistoryLot(null)} />
      )}
    </div>
  );
}
