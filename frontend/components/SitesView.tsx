import React, { useMemo, useState } from "react";
import { Edit3, Eye, Plus } from "lucide-react";
import {
  type Person,
  type Site,
  type State,
} from "../../packages/shared";
import type { SubmitFn } from "./AdminViews";
import {
  ConfirmDialog,
  DetailInspector,
  EmptyState,
  FilterBar,
  HistoryButton,
  HistoryDrawer,
  HistoryList,
  Modal,
  SearchInput,
  Select,
  StatusBadge,
  values,
} from "./Shared";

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
  const isAdmin = person.role === "admin";
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "point" | "shelter">("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [inspected, setInspected] = useState<Site | null>(null);
  const [statusTarget, setStatusTarget] = useState<{
    site: Site;
    nextStatus: "active" | "inactive" | "archived";
  } | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Site | null>(null);

  const siteStats = useMemo(() => {
    const map = new Map<string, { lots: number; needs: number }>();
    for (const st of s.sites) {
      map.set(st.id, {
        lots: s.lots.filter((l) => l.site === st.id).length,
        needs: s.needs.filter((n) => n.site === st.id).length,
      });
    }
    return map;
  }, [s.sites, s.lots, s.needs]);

  const visibleSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return s.sites.filter((x) => {
      if (kindFilter !== "all" && x.kind !== kindFilter) return false;
      if (!q) return true;
      return [x.name, x.ward, x.address || "", x.contact || "", x.status || "active"]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [s.sites, kindFilter, search]);

  return (
    <div className="stack">
      <article>
        <div className="panel-header">
          <h2>
            All sites <span className="count-pill">{visibleSites.length}</span>
          </h2>
          <button type="button" className="primary" disabled={busy} onClick={() => setShowCreate(true)}>
            <Plus /> Add site
          </button>
        </div>

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search site, ward, address..." />
          <div className="tabs" role="tablist" aria-label="Site type filter">
            {(
              [
                ["all", "All"],
                ["shelter", "Shelters"],
                ["point", "Collection points"],
              ] as const
            ).map(([k, lbl]) => (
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
                <th>Site</th>
                <th>Type</th>
                <th>Status</th>
                <th>Ward &amp; Coords</th>
                <th>Contact / Address</th>
                <th>Records</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleSites.map((x) => {
                const st = x.status ?? "active";
                const counts = siteStats.get(x.id) || { lots: 0, needs: 0 };
                const canRestore = st === "inactive" || (st === "archived" && isAdmin);
                return (
                  <tr key={x.id} className={inspected?.id === x.id ? "selected" : ""}>
                    <td data-label="Site">
                      <b>{x.name}</b>
                      {x.occupancy != null && <small>Occupancy: {x.occupancy}</small>}
                    </td>
                    <td data-label="Type">
                      <StatusBadge label={x.kind === "point" ? "Collection point" : "Shelter"} tone={x.kind} />
                    </td>
                    <td data-label="Status"><StatusBadge label={st} /></td>
                    <td data-label="Ward">
                      <b>{x.ward}</b>
                      <small className="tabular">{x.lat.toFixed(4)}, {x.lng.toFixed(4)}</small>
                    </td>
                    <td data-label="Contact">
                      <small>{x.address || "-"}</small>
                      {x.contact && <small>{x.contact}</small>}
                    </td>
                    <td data-label="Records" className="tabular nowrap-cell">
                      <small>
                        {counts.lots} {counts.lots === 1 ? "lot" : "lots"} / {counts.needs} {counts.needs === 1 ? "need" : "needs"}
                      </small>
                    </td>
                    <td data-label="Actions">
                      <div className="row table-actions">
                        <button type="button" className="sm" onClick={() => setInspected(x)}>
                          <Eye /> Details
                        </button>
                        <button type="button" className="sm" disabled={busy} onClick={() => setEditing(x)}>
                          <Edit3 /> Edit
                        </button>
                        {st === "active" && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "inactive" })}>
                            Deactivate
                          </button>
                        )}
                        {canRestore && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "active" })}>
                            Reactivate
                          </button>
                        )}
                        {isAdmin && st !== "archived" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ site: x, nextStatus: "archived" })}>
                            Archive
                          </button>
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
            <EmptyState title="No sites match your filter" description="Adjust search terms or register a new site." />
          </div>
        )}
      </article>

      {inspected && (
        <DetailInspector
          title={inspected.name}
          subtitle={`${inspected.kind === "point" ? "Collection point" : "Shelter"} · ${inspected.ward}`}
          onClose={() => setInspected(null)}
        >
          <div className="meta-grid">
            <div><small>Status</small><StatusBadge label={inspected.status ?? "active"} /></div>
            <div><small>Coordinates</small><b className="tabular">{inspected.lat.toFixed(4)}, {inspected.lng.toFixed(4)}</b></div>
            <div><small>Lots</small><b>{siteStats.get(inspected.id)?.lots ?? 0}</b></div>
            <div><small>Needs</small><b>{siteStats.get(inspected.id)?.needs ?? 0}</b></div>
            {inspected.kind === "shelter" && (
              <div><small>Occupancy</small><b>{inspected.occupancy != null ? inspected.occupancy : "Not set"}</b></div>
            )}
          </div>
          {inspected.address && <div><small>Address</small><p className="mt-4">{inspected.address}</p></div>}
          {inspected.contact && <div><small>Contact</small><p className="mt-4">{inspected.contact}</p></div>}
          <div>
            <h3>Change history</h3>
            <div className="mt-8"><HistoryList entries={inspected.history} /></div>
          </div>
        </DetailInspector>
      )}

      {showCreate && (
        <Modal title="Add site" onClose={() => setShowCreate(false)}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            await submit("site", {
              kind: f.kind,
              name: String(f.name || "").trim(),
              ward: String(f.ward || "").trim(),
              lat: Number(f.lat),
              lng: Number(f.lng),
              ...(f.kind === "shelter" && String(f.occupancy || "").trim() !== ""
                ? { occupancy: Math.floor(Number(f.occupancy)) }
                : {}),
              address: String(f.address || "").trim() || undefined,
              contact: String(f.contact || "").trim() || undefined,
            });
            setShowCreate(false);
          }}>
            <Select name="kind" label="Site type" options={[{ value: "point", label: "Collection point" }, { value: "shelter", label: "Shelter" }]} />
            <label>Name<input name="name" maxLength={70} required /></label>
            <label>Ward<input name="ward" maxLength={60} required /></label>
            <div className="pair">
              <label>Latitude (-90 to 90)<input name="lat" type="number" step="any" min={-90} max={90} placeholder="28.55" required /></label>
              <label>Longitude (-180 to 180)<input name="lng" type="number" step="any" min={-180} max={180} placeholder="77.22" required /></label>
            </div>
            <label>Address (optional)<input name="address" maxLength={200} /></label>
            <label>Occupancy for shelters (optional, 0-100000)<input name="occupancy" type="number" min={0} max={100000} step={1} placeholder="Leave blank if unknown" /></label>
            <label>Contact (optional)<input name="contact" maxLength={120} /></label>
            <button className="primary" disabled={busy}>Save site</button>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title={`Edit site - ${editing.name}`} onClose={() => setEditing(null)}>
          {(() => {
            const counts = siteStats.get(editing.id) || { lots: 0, needs: 0 };
            const hasRefs = counts.lots > 0 || counts.needs > 0;
            return (
              <form onSubmit={async (e) => {
                e.preventDefault();
                const f = values(e.currentTarget);
                await submit("site_update", {
                  site: editing.id,
                  name: String(f.name || "").trim(),
                  ward: String(f.ward || "").trim(),
                  ...(!hasRefs ? { kind: f.kind } : {}),
                  lat: Number(f.lat),
                  lng: Number(f.lng),
                  address: String(f.address || "").trim(),
                  contact: String(f.contact || "").trim(),
                  ...(editing.kind === "shelter" && String(f.occupancy || "").trim() !== ""
                    ? { occupancy: Math.floor(Number(f.occupancy)) }
                    : {}),
                  reason: String(f.reason || "").trim() || undefined,
                });
                setEditing(null);
              }}>
                <Select name="kind" label={hasRefs ? "Site type (locked while lots or needs exist)" : "Site type"} value={editing.kind} disabled={hasRefs} options={[{ value: "point", label: "Collection point" }, { value: "shelter", label: "Shelter" }]} />
                <label>Name<input name="name" defaultValue={editing.name} maxLength={70} required /></label>
                <label>Ward<input name="ward" defaultValue={editing.ward} maxLength={60} required /></label>
                <div className="pair">
                  <label>Latitude (-90 to 90)<input name="lat" type="number" step="any" min={-90} max={90} defaultValue={editing.lat} required /></label>
                  <label>Longitude (-180 to 180)<input name="lng" type="number" step="any" min={-180} max={180} defaultValue={editing.lng} required /></label>
                </div>
                <label>Address<input name="address" defaultValue={editing.address || ""} maxLength={200} /></label>
                {editing.kind === "shelter" && (
                  <label>Occupancy (0-100000, blank keeps current)<input name="occupancy" type="number" min={0} max={100000} step={1} defaultValue={editing.occupancy ?? ""} placeholder="Not set" /></label>
                )}
                <label>Contact<input name="contact" defaultValue={editing.contact || ""} maxLength={120} /></label>
                <label>Update note / reason (optional)<input name="reason" maxLength={300} /></label>
                <button className="primary" disabled={busy}>Save changes</button>
              </form>
            );
          })()}
        </Modal>
      )}

      {statusTarget && (
        <ConfirmDialog
          title={`${statusTarget.nextStatus === "active" ? "Reactivate" : statusTarget.nextStatus === "inactive" ? "Deactivate" : "Archive"} site`}
          description={
            statusTarget.nextStatus === "archived"
              ? `Archive ${statusTarget.site.name}? Archived sites are hidden from dispatch and can only be restored by an administrator.`
              : statusTarget.nextStatus === "inactive"
                ? `Deactivate ${statusTarget.site.name}? Sites with active claims cannot be deactivated.`
                : `Reactivate ${statusTarget.site.name} for active dispatch?`
          }
          confirmLabel={statusTarget.nextStatus === "active" ? "Reactivate site" : statusTarget.nextStatus === "inactive" ? "Deactivate site" : "Archive site"}
          danger={statusTarget.nextStatus !== "active"}
          requireReason={statusTarget.nextStatus === "archived" ? "required" : "optional"}
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            await submit("site_status", { site: statusTarget.site.id, status: statusTarget.nextStatus, reason });
            setStatusTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={`Site history - ${historyTarget.name}`} entries={historyTarget.history} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
