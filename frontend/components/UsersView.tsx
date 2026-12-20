import React, { useEffect, useMemo, useRef, useState } from "react";
import { Edit3 } from "lucide-react";
import {
  type HistoryEntry,
  type Invitation,
  type Person,
  type Role,
  type State,
  type UserRecord,
  roles,
} from "../../packages/shared";
import { fetchUsers } from "../api";
import { useI18n } from "../i18n/context";
import type { InviteNotice, SubmitFn } from "./AdminViews";
import { InvitationsPanel } from "./InvitationsPanel";
import {
  ConfirmDialog, EmptyState, FilterBar, HistoryButton, HistoryDrawer, Modal,
  SearchInput, Select, SiteCheckboxList, StatusBadge, siteKindForRole, siteNames, values,
} from "./Shared";

export function UsersView({
  s,
  person,
  busy,
  submit,
  inviteNotice,
  onClearInviteNotice,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  inviteNotice: InviteNotice | null;
  onClearInviteNotice: () => void;
}) {
  const { t, hi, roleName, statusName } = useI18n();
  const isAdmin = person.role === "admin";
  const [usersData, setUsersData] = useState<UserRecord[]>(() =>
    Array.isArray(s.users) ? s.users : [],
  );
  const [invitesData, setInvitesData] = useState<Invitation[]>(() =>
    Array.isArray(s.invitations) ? s.invitations : [],
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");
  const [editError, setEditError] = useState("");

  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [editSiteIds, setEditSiteIds] = useState<string[]>([]);
  const [roleUser, setRoleUser] = useState<UserRecord | null>(null);
  const [targetRole, setTargetRole] = useState<Role>("volunteer");
  const [roleSiteIds, setRoleSiteIds] = useState<string[]>([]);
  const [roleReason, setRoleReason] = useState("");
  const [confirmRoleOpen, setConfirmRoleOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<{
    user: UserRecord;
    nextStatus: "active" | "suspended" | "revoked";
  } | null>(null);
  const [historyTarget, setHistoryTarget] = useState<{
    title: string;
    entries?: HistoryEntry[];
  } | null>(null);

  const tRef = useRef(t);
  tRef.current = t;
  const filterRoles: readonly Role[] = isAdmin
    ? roles
    : (["volunteer", "point_manager", "shelter_staff"] as const);

  useEffect(() => {
    let activeReq = true;
    setLoading(true);
    setLoadError("");
    fetchUsers()
      .then((data) => {
        if (!activeReq) return;
        setUsersData(Array.isArray(data?.users) ? data.users : []);
        setInvitesData(Array.isArray(data?.invitations) ? data.invitations : []);
      })
      .catch((e: any) => {
        if (!activeReq) return;
        setLoadError(
          e?.message ||
            tRef.current("Could not load users", "उपयोगकर्ता लोड नहीं हो सके"),
        );
      })
      .finally(() => {
        if (activeReq) setLoading(false);
      });
    return () => {
      activeReq = false;
    };
  }, [s.version]);

  const visibleUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usersData.filter((u) => {
      if (!isAdmin && (u.role === "admin" || u.role === "coordinator")) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return [u.id, u.displayName, u.email, u.role, u.status].join(" ").toLowerCase().includes(q);
    });
  }, [usersData, isAdmin, roleFilter, search]);

  const visibleInvites = useMemo(
    () => (isAdmin ? invitesData : invitesData.filter((inv) => inv.role !== "admin" && inv.role !== "coordinator")),
    [invitesData, isAdmin],
  );

  return (
    <div className="stack">
      <InvitationsPanel
        s={s} person={person} isAdmin={isAdmin} busy={busy} submit={submit}
        visibleInvites={visibleInvites} inviteNotice={inviteNotice} onClearInviteNotice={onClearInviteNotice}
      />

      <article>
        <div className="panel-header">
          <div>
            <h2>{t("Team directory", "टीम निर्देशिका")} <span className="count-pill">{visibleUsers.length}</span></h2>
            {!isAdmin && (
              <small className="mt-4">
                {t("Coordinators manage volunteers, point managers, and shelter staff. Role changes require an administrator.", "समन्वयक स्वयंसेवकों, संग्रह केंद्र प्रबंधकों और आश्रय स्थल कर्मियों का प्रबंधन करते हैं। भूमिका बदलाव के लिए प्रशासक आवश्यक है।")}
              </small>
            )}
          </div>
          {loading && <small>{t("Refreshing...", "ताज़ा किया जा रहा है...")}</small>}
        </div>

        {loadError && <div className="warning mb-12">{loadError}</div>}

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder={t("Search name, username, email...", "नाम, उपयोगकर्ता नाम, ईमेल खोजें...")} />
          <select aria-label={t("Filter by role", "भूमिका से फ़िल्टर करें")} style={{ width: "auto", minWidth: 160 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | Role)}>
            <option value="all">{t("All roles", "सभी भूमिकाएँ")}</option>
            {filterRoles.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
          </select>
        </FilterBar>

        <div className="table-wrap mt-12">
          <table>
            <thead>
              <tr>
                <th>{t("User", "उपयोगकर्ता")}</th>
                <th>{t("Role", "भूमिका")}</th>
                <th>{t("Status", "स्थिति")}</th>
                <th>{t("Assigned sites", "निर्दिष्ट स्थल")}</th>
                <th>{t("Actions", "कार्रवाई")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => {
                const isSelf = u.id === person.id;
                const editKind = siteKindForRole(u.role);
                return (
                  <tr key={u.id}>
                    <td><b>{u.displayName || u.id}</b><small>{u.id} · {u.email}{u.phone ? ` · ${u.phone}` : ""}</small></td>
                    <td><StatusBadge label={roleName(u.role)} tone={u.role} /></td>
                    <td><StatusBadge label={statusName(u.status)} tone={u.status} /></td>
                    <td><small>{editKind ? siteNames(s.sites, u.siteIds, t("All / None", "सभी / कोई नहीं")) : t("All / Org-wide", "सभी / संगठन-व्यापी")}</small></td>
                    <td>
                      <div className="row table-actions">
                        <button type="button" className="sm" disabled={busy} onClick={() => { setEditingUser(u); setEditSiteIds([...(Array.isArray(u.siteIds) ? u.siteIds : [])]); setEditError(""); }}><Edit3 /> {t("Edit", "संपादित करें")}</button>
                        {isAdmin && !isSelf && (
                          <button type="button" className="sm" disabled={busy} onClick={() => { setRoleUser(u); setTargetRole(u.role); setRoleSiteIds([...(Array.isArray(u.siteIds) ? u.siteIds : [])]); setRoleReason(""); setConfirmRoleOpen(false); }}>{t("Change role", "भूमिका बदलें")}</button>
                        )}
                        {!isSelf && u.status === "active" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "suspended" })}>{t("Suspend", "निलंबित करें")}</button>
                        )}
                        {!isSelf && u.status !== "active" && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "active" })}>{t("Reactivate", "पुनः सक्रिय करें")}</button>
                        )}
                        {!isSelf && u.status !== "revoked" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "revoked" })}>{t("Revoke", "निरस्त करें")}</button>
                        )}
                        {isAdmin && (
                          <HistoryButton onClick={() => setHistoryTarget({ title: `${t("History", "इतिहास")} - ${u.displayName || u.id}`, entries: u.history })} />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visibleUsers.length && <div className="mt-12"><EmptyState title={t("No users found in your scope", "आपके कार्यक्षेत्र में कोई उपयोगकर्ता नहीं मिला")} /></div>}
      </article>

      {editingUser && (
        <Modal title={`${t("Edit user", "उपयोगकर्ता संपादित करें")} - ${editingUser.id}`} onClose={() => { setEditingUser(null); setEditError(""); }}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            const displayName = String(f.displayName || "").trim();
            if (!displayName) {
              setEditError(t("Display name is required.", "प्रदर्शित नाम आवश्यक है।"));
              return;
            }
            setEditError("");
            const kind = siteKindForRole(editingUser.role);
            const ok = await submit("user_update", {
              userId: editingUser.id,
              displayName,
              phone: String(f.phone || "").trim(),
              ...(kind ? { siteIds: editSiteIds } : {}),
              reason: String(f.reason || "").trim() || undefined,
            });
            if (ok) setEditingUser(null);
          }}>
            <label>{t("Display name", "प्रदर्शित नाम")}<input name="displayName" defaultValue={editingUser.displayName} maxLength={80} required /></label>
            <label>{t("Phone", "फ़ोन")}<input name="phone" defaultValue={editingUser.phone || ""} maxLength={40} /></label>
            {siteKindForRole(editingUser.role) && (
              <div>
                <small className="mb-6">{siteKindForRole(editingUser.role) === "point" ? t("Assigned collection points", "निर्दिष्ट संग्रह केंद्र") : t("Assigned shelters", "निर्दिष्ट आश्रय स्थल")}</small>
                <SiteCheckboxList sites={s.sites} kind={siteKindForRole(editingUser.role)!} selected={editSiteIds} onChange={setEditSiteIds} />
              </div>
            )}
            <label>{t("Note / reason (optional)", "टिप्पणी / कारण (वैकल्पिक)")}<input name="reason" maxLength={300} /></label>
            {editError && <small className="text-danger" role="alert">{editError}</small>}
            <button className="primary" disabled={busy}>{t("Save user", "उपयोगकर्ता सहेजें")}</button>
          </form>
        </Modal>
      )}

      {roleUser && !confirmRoleOpen && (
        <Modal title={`${t("Change role", "भूमिका बदलें")} - ${roleUser.id}`} onClose={() => setRoleUser(null)}>
          <form onSubmit={(e) => { e.preventDefault(); setConfirmRoleOpen(true); }}>
            <div className="row"><small>{t("Current role:", "वर्तमान भूमिका:")}</small><StatusBadge label={roleName(roleUser.role)} tone={roleUser.role} /></div>
            <Select name="role" label={t("New role", "नई भूमिका")} value={targetRole} onChange={(val) => {
              const r = val as Role;
              setTargetRole(r);
              const k = siteKindForRole(r);
              const safeUserSites = Array.isArray(roleUser.siteIds) ? roleUser.siteIds : [];
              const safeSites = Array.isArray(s.sites) ? s.sites : [];
              setRoleSiteIds(k ? safeUserSites.filter((sid) => safeSites.some((st) => st.id === sid && st.kind === k)) : []);
            }} options={roles.map((r) => ({ value: r, label: roleName(r) }))} />
            {siteKindForRole(targetRole) && (
              <div>
                <small className="mb-6">{siteKindForRole(targetRole) === "point" ? t("Assigned collection points", "निर्दिष्ट संग्रह केंद्र") : t("Assigned shelters", "निर्दिष्ट आश्रय स्थल")}</small>
                <SiteCheckboxList sites={s.sites} kind={siteKindForRole(targetRole)!} selected={roleSiteIds} onChange={setRoleSiteIds} />
              </div>
            )}
            <label>{t("Reason (optional)", "कारण (वैकल्पिक)")}<textarea rows={2} value={roleReason} onChange={(e) => setRoleReason(e.target.value)} maxLength={300} /></label>
            <button className="primary" disabled={busy}>{t("Continue to confirmation", "पुष्टि पर आगे बढ़ें")}</button>
          </form>
        </Modal>
      )}

      {roleUser && confirmRoleOpen && (
        <ConfirmDialog
          title={t("Confirm role change", "भूमिका परिवर्तन की पुष्टि करें")}
          description={hi ? `${roleUser.displayName || roleUser.id} की भूमिका ${roleName(roleUser.role)} से ${roleName(targetRole)} में बदलें?` : `Change ${roleUser.displayName || roleUser.id} from ${roleName(roleUser.role)} to ${roleName(targetRole)}?`}
          confirmLabel={t("Confirm role change", "भूमिका परिवर्तन की पुष्टि करें")}
          danger
          busy={busy}
          onCancel={() => setConfirmRoleOpen(false)}
          onConfirm={async () => {
            if (await submit("user_role", { userId: roleUser.id, role: targetRole, siteIds: siteKindForRole(targetRole) ? roleSiteIds : [], reason: roleReason.trim() || undefined })) {
              setConfirmRoleOpen(false);
              setRoleUser(null);
            }
          }}
        />
      )}

      {statusTarget && (
        <ConfirmDialog
          title={statusTarget.nextStatus === "active" ? t("Reactivate account", "खाता पुनः सक्रिय करें") : statusTarget.nextStatus === "suspended" ? t("Suspend account", "खाता निलंबित करें") : t("Revoke account", "खाता निरस्त करें")}
          description={hi ? `${statusTarget.user.displayName || statusTarget.user.id} (${statusTarget.user.id}) की स्थिति ${statusName(statusTarget.nextStatus)} करें? निलंबित और निरस्त उपयोगकर्ता तुरंत अवरुद्ध हो जाते हैं।` : `Set ${statusTarget.user.displayName || statusTarget.user.id} (${statusTarget.user.id}) to ${statusTarget.nextStatus}? Suspended and revoked users are blocked immediately.`}
          confirmLabel={statusTarget.nextStatus === "active" ? t("Reactivate", "पुनः सक्रिय करें") : statusTarget.nextStatus === "suspended" ? t("Suspend account", "खाता निलंबित करें") : t("Revoke account", "खाता निरस्त करें")}
          danger={statusTarget.nextStatus !== "active"}
          requireReason={statusTarget.nextStatus === "active" ? "optional" : "required"}
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            if (await submit("user_status", { userId: statusTarget.user.id, status: statusTarget.nextStatus, reason })) {
              setStatusTarget(null);
            }
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={historyTarget.title} entries={historyTarget.entries} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
