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
import type { InviteNotice, SubmitFn } from "./AdminViews";
import { InvitationsPanel } from "./InvitationsPanel";
import {
  ConfirmDialog,
  EmptyState,
  FilterBar,
  HistoryButton,
  HistoryDrawer,
  Modal,
  SearchInput,
  Select,
  SiteCheckboxList,
  StatusBadge,
  roleLabel,
  siteKindForRole,
  siteNames,
  values,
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
  const isAdmin = person.role === "admin";
  const [usersData, setUsersData] = useState<UserRecord[]>(s.users);
  const [invitesData, setInvitesData] = useState<Invitation[]>(s.invitations);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | Role>("all");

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

  const fallbackUsersRef = useRef(s.users);
  const fallbackInvitesRef = useRef(s.invitations);
  fallbackUsersRef.current = s.users;
  fallbackInvitesRef.current = s.invitations;

  useEffect(() => {
    let activeReq = true;
    setLoading(true);
    setLoadError("");
    fetchUsers()
      .then((data) => {
        if (!activeReq) return;
        setUsersData(data.users);
        setInvitesData(data.invitations);
      })
      .catch((e: any) => {
        if (!activeReq) return;
        setLoadError(e.message || "Could not load users");
        setUsersData(fallbackUsersRef.current);
        setInvitesData(fallbackInvitesRef.current);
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
        s={s}
        person={person}
        isAdmin={isAdmin}
        busy={busy}
        submit={submit}
        visibleInvites={visibleInvites}
        inviteNotice={inviteNotice}
        onClearInviteNotice={onClearInviteNotice}
      />

      <article>
        <div className="panel-header">
          <div>
            <h2>Team directory <span className="count-pill">{visibleUsers.length}</span></h2>
            {!isAdmin && (
              <small className="mt-4">
                Coordinators manage volunteers, point managers, and shelter staff. Role changes require an administrator.
              </small>
            )}
          </div>
          {loading && <small>Refreshing...</small>}
        </div>

        {loadError && <div className="warning mb-12">{loadError}</div>}

        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, username, email..." />
          <select aria-label="Filter by role" style={{ width: "auto", minWidth: 160 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as "all" | Role)}>
            <option value="all">All roles</option>
            {roles.map((r) => (
              <option key={r} value={r}>{roleLabel[r] || r}</option>
            ))}
          </select>
        </FilterBar>

        <div className="table-wrap mt-12">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Assigned sites</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => {
                const isSelf = u.id === person.id;
                const editKind = siteKindForRole(u.role);
                return (
                  <tr key={u.id}>
                    <td>
                      <b>{u.displayName || u.id}</b>
                      <small>{u.id} · {u.email}{u.phone ? ` · ${u.phone}` : ""}</small>
                    </td>
                    <td><StatusBadge label={roleLabel[u.role] || u.role} tone={u.role} /></td>
                    <td><StatusBadge label={u.status} /></td>
                    <td><small>{editKind ? siteNames(s.sites, u.siteIds) : "All / Org-wide"}</small></td>
                    <td>
                      <div className="row table-actions">
                        <button type="button" className="sm" disabled={busy} onClick={() => { setEditingUser(u); setEditSiteIds([...u.siteIds]); }}>
                          <Edit3 /> Edit
                        </button>
                        {isAdmin && !isSelf && (
                          <button type="button" className="sm" disabled={busy} onClick={() => { setRoleUser(u); setTargetRole(u.role); setRoleSiteIds([...u.siteIds]); setRoleReason(""); setConfirmRoleOpen(false); }}>
                            Change role
                          </button>
                        )}
                        {!isSelf && u.status === "active" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "suspended" })}>Suspend</button>
                        )}
                        {!isSelf && u.status !== "active" && (
                          <button type="button" className="sm" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "active" })}>Reactivate</button>
                        )}
                        {!isSelf && u.status !== "revoked" && (
                          <button type="button" className="sm danger" disabled={busy} onClick={() => setStatusTarget({ user: u, nextStatus: "revoked" })}>Revoke</button>
                        )}
                        {isAdmin && (
                          <HistoryButton onClick={() => setHistoryTarget({ title: `History - ${u.displayName || u.id}`, entries: u.history })} />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visibleUsers.length && <div className="mt-12"><EmptyState title="No users found in your scope" /></div>}
      </article>

      {editingUser && (
        <Modal title={`Edit user - ${editingUser.id}`} onClose={() => setEditingUser(null)}>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            const kind = siteKindForRole(editingUser.role);
            await submit("user_update", {
              userId: editingUser.id,
              displayName: String(f.displayName || "").trim(),
              phone: String(f.phone || "").trim(),
              ...(kind ? { siteIds: editSiteIds } : {}),
              reason: String(f.reason || "").trim() || undefined,
            });
            setEditingUser(null);
          }}>
            <label>Display name<input name="displayName" defaultValue={editingUser.displayName} maxLength={80} required /></label>
            <label>Phone<input name="phone" defaultValue={editingUser.phone || ""} maxLength={40} /></label>
            {siteKindForRole(editingUser.role) && (
              <div>
                <small className="mb-6">Assigned {siteKindForRole(editingUser.role) === "point" ? "collection points" : "shelters"}</small>
                <SiteCheckboxList sites={s.sites} kind={siteKindForRole(editingUser.role)!} selected={editSiteIds} onChange={setEditSiteIds} />
              </div>
            )}
            <label>Note / reason (optional)<input name="reason" maxLength={300} /></label>
            <button className="primary" disabled={busy}>Save user</button>
          </form>
        </Modal>
      )}

      {roleUser && !confirmRoleOpen && (
        <Modal title={`Change role - ${roleUser.id}`} onClose={() => setRoleUser(null)}>
          <form onSubmit={(e) => { e.preventDefault(); setConfirmRoleOpen(true); }}>
            <div className="row"><small>Current role:</small><StatusBadge label={roleLabel[roleUser.role] || roleUser.role} tone={roleUser.role} /></div>
            <Select name="role" label="New role" value={targetRole} onChange={(val) => {
              const r = val as Role;
              setTargetRole(r);
              const k = siteKindForRole(r);
              setRoleSiteIds(k ? roleUser.siteIds.filter((sid) => s.sites.some((st) => st.id === sid && st.kind === k)) : []);
            }} options={roles.map((r) => ({ value: r, label: roleLabel[r] || r }))} />
            {siteKindForRole(targetRole) && (
              <div>
                <small className="mb-6">Assigned {siteKindForRole(targetRole) === "point" ? "collection points" : "shelters"}</small>
                <SiteCheckboxList sites={s.sites} kind={siteKindForRole(targetRole)!} selected={roleSiteIds} onChange={setRoleSiteIds} />
              </div>
            )}
            <label>Reason (optional)<textarea rows={2} value={roleReason} onChange={(e) => setRoleReason(e.target.value)} maxLength={300} /></label>
            <button className="primary" disabled={busy}>Continue to confirmation</button>
          </form>
        </Modal>
      )}

      {roleUser && confirmRoleOpen && (
        <ConfirmDialog
          title="Confirm role change"
          description={`Change ${roleUser.displayName || roleUser.id} from ${roleLabel[roleUser.role] || roleUser.role} to ${roleLabel[targetRole] || targetRole}?`}
          confirmLabel="Confirm role change"
          danger
          busy={busy}
          onCancel={() => setConfirmRoleOpen(false)}
          onConfirm={async () => {
            await submit("user_role", { userId: roleUser.id, role: targetRole, siteIds: siteKindForRole(targetRole) ? roleSiteIds : [], reason: roleReason.trim() || undefined });
            setConfirmRoleOpen(false);
            setRoleUser(null);
          }}
        />
      )}

      {statusTarget && (
        <ConfirmDialog
          title={`${statusTarget.nextStatus === "active" ? "Reactivate" : statusTarget.nextStatus === "suspended" ? "Suspend" : "Revoke"} account`}
          description={`Set ${statusTarget.user.displayName || statusTarget.user.id} (${statusTarget.user.id}) to ${statusTarget.nextStatus}? Suspended and revoked users are blocked immediately.`}
          confirmLabel={statusTarget.nextStatus === "active" ? "Reactivate" : statusTarget.nextStatus === "suspended" ? "Suspend account" : "Revoke account"}
          danger={statusTarget.nextStatus !== "active"}
          requireReason={statusTarget.nextStatus === "active" ? "optional" : "required"}
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            await submit("user_status", { userId: statusTarget.user.id, status: statusTarget.nextStatus, reason });
            setStatusTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer title={historyTarget.title} entries={historyTarget.entries} onClose={() => setHistoryTarget(null)} />
      )}
    </div>
  );
}
