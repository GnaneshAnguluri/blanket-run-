import React, { useMemo, useState } from "react";
import { Edit3, Eye, Plus } from "lucide-react";
import {
  type Person,
  type Site,
  type State,
} from "../../packages/shared";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import {
  ConfirmDialog, DetailInspector, EmptyState, FilterBar, HistoryButton,
  HistoryDrawer, HistoryList, Modal, SearchInput, Select, StatusBadge, values,
} from "./Shared";
import { formatCoord } from "./ui/FormFields";

export function SitesView({
  s,
  person,
  busy,
  submit,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
}) {
  const { t, hi, statusName } = useI18n();
  const isAdmin = person.role === "admin";
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "point" | "shelter">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [createKind, setCreateKind] = useState<"point" | "shelter">("point");
  const [editing, setEditing] = useState<Site | null>(null);
  const [editKind, setEditKind] = useState<"point" | "shelter">("point");
  const [inspectedSiteId, setInspectedSiteId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [statusTarget, setStatusTarget] = useState<{
    site: Site;
    nextStatus: "active" | "inactive" | "archived";
  } | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Site | null>(null);

  const sites = useMemo(() => (Array.isArray(s.sites) ? s.sites : []), [s.sites]);
  const lots = useMemo(() => (Array.isArray(s.lots) ? s.lots : []), [s.lots]);
  const needs = useMemo(() => (Array.isArray(s.needs) ? s.needs : []), [s.needs]);
  const inspected = useMemo(
    () => (inspectedSiteId ? sites.find((x) => x.id === inspectedSiteId) ?? null : null),
    [inspectedSiteId, sites],
  );

  const kindOptions = useMemo(
    () => [
      { value: "point", label: statusName("point") },
      { value: "shelter", label: statusName("shelter") },
    ],
    [statusName],
  );

  const siteStats = useMemo(() => {
    const map = new Map<string, { lots: number; needs: number }>();
    for (const st of sites) {
      map.set(st.id, {
        lots: lots.filter((l) => l.site === st.id).length,
        needs: needs.filter((n) => n.site === st.id).length,
      });
    }
    return map;
  }, [sites, lots, needs]);

  const visibleSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((x) => {
      if (kindFilter !== "all" && x.kind !== kindFilter) return false;
      if (!q) return true;
      return [x.name, x.ward, x.address || "", x.contact || "", x.status || "active"]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [sites, kindFilter, search]);

  return (
    <div className="stack">
      <article>
        <div className="panel-header">
          <h2>{t("All sites", "सभी स्थल")} <span className="count-pill">{visibleSites.length}</span></h2>
          <button type="button" className="primary" disabled={busy} onClick={() => { setCreateKind("point"); setFormError(""); setShowCreate(true); }}>
            <Plus /> {t("Add site", "स्थल जोड़ें")}
          </button>
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder={t("Search site, ward, address...", "स्थल, वार्ड, पता खोजें...")} />
          <div className="tabs" role="tablist" aria-label={t("Site type filter", "स्थल प्रकार फ़िल्टर")}>
            {([["all", t("All", "सभी")], ["shelter", t("Shelters", "आश्रय स्थल")], ["point", t("Collection points", "संग्रह केंद्र")]] as const).map(([k, lbl]) => (
              <button key={k} type="button" role="tab" aria-selected={kindFilter === k} className={kindFilter === k ? "tab active" : "tab"} onClick={() => setKindFilter(k)}>
                {lbl}
              </button>
            ))}
          </div>
        </FilterBar>

        <div className="table-wrap mt-12">
          <table className="responsive-table">
            <thead>
              <tr>
                <th>{t("Site", "स्थल")}</th>
                <th>{t("Type", "प्रकार")}</th>
                <th>{t("Status", "स्थिति")}</th>
                <th>{t("Ward & Coords", "वार्ड और निर्देशांक")}</th>
                <th>{t("Contact / Address", "संपर्क / पता")}</th>
                <th>{t("Records", "रिकॉर्ड")}</th>
                <th>{t("Actions", "कार्रवाई")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleSites.map((x) => {
                const st = x.status ?? "active";
                const counts = siteStats.get(x.id) || { lots: 0, needs: 0 };
                const canRestore = st === "inactive" || (st === "archived" && isAdmin);
                return (
                  <tr key={x.id} className={inspectedSiteId === x.id ? "selected" : ""}>
                    <td data-label={t("Site", "स्थल")}>
                      <b>{x.name}</b>
                      {x.occupancy != null && <small>{t("Occupancy", "उपस्थिति")}: {x.occupancy}</small>}
                    </td>
                    <td data-label={t("Type", "प्रकार")}>
                      <StatusBadge label={statusName(x.kind)} tone={x.kind} />
                    </td>
                    <td data-label={t("Status", "स्थिति")}><StatusBadge label={statusName(st)} tone={st} /></td>
                    <td data-label={t("Ward", "वार्ड")}>
                      <b>{x.ward}</b>
                      <small className="tabular">{formatCoord(x.lat)}, {formatCoord(x.lng)}</small>
                    </td>
                    <td data-label={t("Contact", "संपर्क")}>
                      <small>{x.address || "-"}</small>
                      {x.contact && <small>{x.contact}</small>}
                    </td>
                    <td data-label={t("Records", "रिकॉर्ड")} className="tabular nowrap-cell">
                      <small>
                        {hi ? `${counts.lots} लॉट / ${counts.needs} अनुरोध` : `${counts.lots} ${counts.lots === 1 ? "lot" : "lots"} / ${counts.needs} ${counts.needs === 1 ? "need" : "needs"}`}
                      </small>
                    </td>
                    <td data-label={t("Actions", "कार्रवाई")} className="actions-cell">
                      <div className="row table-actions">
                        <button type="button" className="sm" onClick={() => setInspectedSiteId(x.id)}><Eye /> {t("Details", "विवरण")}</button>
                        <button type="button" className="sm" disabled={busy} onClick={() => { setEditing(x); setEditKind(x.kind); setFormError(""); }}><Edit3 /> {t("Edit", "संपादित करें")}</button>
                        {st === "active" && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "inactive" })}>{t("Deactivate", "निष्क्रिय करें")}</button>
                        )}
                        {canRestore && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "active" })}>{t("Reactivate", "पुनः सक्रिय करें")}</button>
                        )}
                        {isAdmin && st !== "archived" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "archived" })}>{t("Archive", "संग्रहीत करें")}</button>
                        )}
                        <HistoryButton onClick={() => setHistoryTarget(x)} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visibleSites.length && (
          <div className="mt-12">
            <EmptyState title={t("No sites match your filter", "इस फ़िल्टर से कोई स्थल मेल नहीं खाता")} description={t("Adjust search terms or register a new site.", "खोज शब्द बदलें या नया स्थल जोड़ें।")} />
          </div>
        )}
      </article>

      {inspected && (
        <DetailInspector title={inspected.name} subtitle={`${statusName(inspected.kind)} · ${inspected.ward}`} onClose={() => setInspectedSiteId(null)}>
          <div className="meta-grid">
            <div><small>{t("Status", "स्थिति")}</small><StatusBadge label={statusName(inspected.status ?? "active")} tone={inspected.status ?? "active"} /></div>
            <div><small>{t("Coordinates", "निर्देशांक")}</small><b className="tabular">{formatCoord(inspected.lat)}, {formatCoord(inspected.lng)}</b></div>
            <div><small>{t("Lots", "लॉट")}</small><b>{siteStats.get(inspected.id)?.lots ?? 0}</b></div>
            <div><small>{t("Needs", "अनुरोध")}</small><b>{siteStats.get(inspected.id)?.needs ?? 0}</b></div>
            {inspected.kind === "shelter" && (
              <div><small>{t("Occupancy", "उपस्थिति")}</small><b>{inspected.occupancy != null ? inspected.occupancy : t("Not set", "दर्ज नहीं")}</b></div>
            )}
          </div>
          {inspected.address && <div><small>{t("Address", "पता")}</small><p className="mt-4">{inspected.address}</p></div>}
          {inspected.contact && <div><small>{t("Contact", "संपर्क")}</small><p className="mt-4">{inspected.contact}</p></div>}
          <div><h3>{t("Change history", "परिवर्तन इतिहास")}</h3><div className="mt-8"><HistoryList entries={inspected.history} /></div></div>
        </DetailInspector>
      )}

      {showCreate && (
        <Modal title={t("Add site", "स्थल जोड़ें")} onClose={() => { setShowCreate(false); setFormError(""); }}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            const name = String(f.name || "").trim();
            const ward = String(f.ward || "").trim();
            if (!name || !ward) {
              setFormError(t("Name and ward are required.", "नाम और वार्ड आवश्यक हैं।"));
              return;
            }
            setFormError("");
            const ok = await submit("site", {
              kind: createKind,
              name,
              ward,
              lat: Number(f.lat),
              lng: Number(f.lng),
              ...(createKind === "shelter" && String(f.occupancy || "").trim() !== "" ? { occupancy: Math.floor(Number(f.occupancy)) } : {}),
              address: String(f.address || "").trim() || undefined,
              contact: String(f.contact || "").trim() || undefined,
            });
            if (ok) setShowCreate(false);
          }}>
            <Select name="kind" label={t("Site type", "स्थल प्रकार")} value={createKind} onChange={(v) => setCreateKind(v as "point" | "shelter")} options={kindOptions} />
            <label>{t("Name", "नाम")}<input name="name" maxLength={70} required /></label>
            <label>{t("Ward", "वार्ड")}<input name="ward" maxLength={60} required /></label>
            <div className="pair">
              <label>{t("Latitude (-90 to 90)", "अक्षांश (-90 से 90)")}<input name="lat" type="number" step="any" min={-90} max={90} placeholder="28.55" required /></label>
              <label>{t("Longitude (-180 to 180)", "देशांतर (-180 से 180)")}<input name="lng" type="number" step="any" min={-180} max={180} placeholder="77.22" required /></label>
            </div>
            <label>{t("Address (optional)", "पता (वैकल्पिक)")}<input name="address" maxLength={200} /></label>
            {createKind === "shelter" && (
              <label>{t("Occupancy (optional, 0-100000)", "उपस्थिति (वैकल्पिक, 0-100000)")}<input name="occupancy" type="number" min={0} max={100000} step={1} placeholder={t("Optional", "वैकल्पिक")} /></label>
            )}
            <label>{t("Contact (optional)", "संपर्क (वैकल्पिक)")}<input name="contact" maxLength={120} /></label>
            {formError && <small className="text-danger" role="alert">{formError}</small>}
            <button className="primary" disabled={busy}>{t("Save site", "स्थल सहेजें")}</button>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title={`${t("Edit site", "स्थल संपादित करें")} - ${editing.name}`} onClose={() => { setEditing(null); setFormError(""); }}>
          {(() => {
            const counts = siteStats.get(editing.id) || { lots: 0, needs: 0 };
            const hasRefs = counts.lots > 0 || counts.needs > 0;
            const effectiveKind = hasRefs ? editing.kind : editKind;
            return (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const f = values(e.currentTarget);
                const name = String(f.name || "").trim();
                const ward = String(f.ward || "").trim();
                if (!name || !ward) {
                  setFormError(t("Name and ward are required.", "नाम और वार्ड आवश्यक हैं।"));
                  return;
                }
                setFormError("");
                const ok = await submit("site_update", {
                  site: editing.id,
                  name,
                  ward,
                  ...(!hasRefs ? { kind: effectiveKind } : {}),
                  lat: Number(f.lat),
                  lng: Number(f.lng),
                  address: String(f.address || "").trim(),
                  contact: String(f.contact || "").trim(),
                  ...(effectiveKind === "shelter" && String(f.occupancy || "").trim() !== "" ? { occupancy: Math.floor(Number(f.occupancy)) } : {}),
                  reason: String(f.reason || "").trim() || undefined,
                });
                if (ok) setEditing(null);
              }}>
                <Select name="kind" label={hasRefs ? t("Site type (locked while lots or needs exist)", "स्थल प्रकार (लॉट या अनुरोध होने पर लॉक)") : t("Site type", "स्थल प्रकार")} value={effectiveKind} disabled={hasRefs} onChange={(v) => setEditKind(v as "point" | "shelter")} options={kindOptions} />
                <label>{t("Name", "नाम")}<input name="name" defaultValue={editing.name} maxLength={70} required /></label>
                <label>{t("Ward", "वार्ड")}<input name="ward" defaultValue={editing.ward} maxLength={60} required /></label>
                <div className="pair">
                  <label>{t("Latitude (-90 to 90)", "अक्षांश (-90 से 90)")}<input name="lat" type="number" step="any" min={-90} max={90} defaultValue={editing.lat} required /></label>
                  <label>{t("Longitude (-180 to 180)", "देशांतर (-180 से 180)")}<input name="lng" type="number" step="any" min={-180} max={180} defaultValue={editing.lng} required /></label>
                </div>
                <label>{t("Address", "पता")}<input name="address" defaultValue={editing.address || ""} maxLength={200} /></label>
                {effectiveKind === "shelter" && (
                  <label>{t("Occupancy (0-100000, blank keeps current)", "उपस्थिति (0-100000, रिक्त रखने पर वर्तमान मान्य)")}<input name="occupancy" type="number" min={0} max={100000} step={1} defaultValue={editing.occupancy ?? ""} placeholder={t("Not set", "दर्ज नहीं")} /></label>
                )}
                <label>{t("Contact", "संपर्क")}<input name="contact" defaultValue={editing.contact || ""} maxLength={120} /></label>
                <label>{t("Update note / reason (optional)", "अद्यतन टिप्पणी / कारण (वैकल्पिक)")}<input name="reason" maxLength={300} /></label>
                {formError && <small className="text-danger" role="alert">{formError}</small>}
                <button className="primary" disabled={busy}>{t("Save changes", "बदलाव सहेजें")}</button>
              </form>
            );
          })()}
        </Modal>
      )}

      {statusTarget && (
        <ConfirmDialog
          title={statusTarget.nextStatus === "active" ? t("Reactivate site", "स्थल पुनः सक्रिय करें") : statusTarget.nextStatus === "inactive" ? t("Deactivate site", "स्थल निष्क्रिय करें") : t("Archive site", "स्थल संग्रहीत करें")}
          description={
            statusTarget.nextStatus === "archived"
              ? hi ? `${statusTarget.site.name} संग्रहीत करें? संग्रहीत स्थल प्रेषण से छिप जाते हैं और केवल प्रशासक ही पुनर्स्थापित कर सकते हैं।` : `Archive ${statusTarget.site.name}? Archived sites are hidden from dispatch and can only be restored by an administrator.`
              : statusTarget.nextStatus === "inactive"
                ? hi ? `${statusTarget.site.name} निष्क्रिय करें? सक्रिय दावों वाले स्थल निष्क्रिय नहीं किए जा सकते।` : `Deactivate ${statusTarget.site.name}? Sites with active claims cannot be deactivated.`
                : hi ? `सक्रिय प्रेषण के लिए ${statusTarget.site.name} को पुनः सक्रिय करें?` : `Reactivate ${statusTarget.site.name} for active dispatch?`
          }
          confirmLabel={statusTarget.nextStatus === "active" ? t("Reactivate site", "स्थल पुनः सक्रिय करें") : statusTarget.nextStatus === "inactive" ? t("Deactivate site", "स्थल निष्क्रिय करें") : t("Archive site", "स्थल संग्रहीत करें")}
          danger={statusTarget.nextStatus !== "active"}
          requireReason={statusTarget.nextStatus === "archived" ? "required" : "optional"}
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            if (await submit("site_status", { site: statusTarget.site.id, status: statusTarget.nextStatus, reason })) {
              setStatusTarget(null);
            }
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={`${t("Site history", "स्थल इतिहास")} - ${historyTarget.name}`} entries={historyTarget.history} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
