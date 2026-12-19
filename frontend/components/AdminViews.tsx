import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Edit3,
  Plus,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import {
  type AuditCategory,
  type HistoryEntry,
  type Invitation,
  type Person,
  type Role,
  type Site,
  type State,
  type UserRecord,
  roles,
} from "../../packages/shared";
import { fetchAuditVerify, fetchUsers } from "../api";
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  HistoryButton,
  HistoryDrawer,
  Modal,
  Select,
  formatDateTime,
  roleLabel,
  siteNames,
  values,
} from "./Shared";

export type SubmitFn = (
  op: string,
  fields?: Record<string, unknown>,
  form?: HTMLFormElement,
) => Promise<void>;

export type InviteNotice = {
  token: string;
  role: string;
  email: string;
  status: string;
};

function siteKindForRole(role: Role): "point" | "shelter" | null {
  if (role === "point_manager") return "point";
  if (role === "shelter_staff") return "shelter";
  return null;
}

function SiteCheckboxList({
  sites,
  kind,
  selected,
  onChange,
}: {
  sites: Site[];
  kind: "point" | "shelter";
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const options = sites.filter((x) => x.kind === kind);
  if (!options.length) {
    return (
      <small>
        No {kind === "point" ? "collection points" : "shelters"} available.
      </small>
    );
  }
  const toggle = (id: string) => {
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id],
    );
  };
  return (
    <div className="checkbox-grid">
      {options.map((x) => (
        <label key={x.id} className="checkbox-row">
          <input
            type="checkbox"
            checked={selected.includes(x.id)}
            onChange={() => toggle(x.id)}
          />
          <span>
            {x.name} ({x.ward})
            {(x.status ?? "active") !== "active" ? ` - ${x.status}` : ""}
          </span>
        </label>
      ))}
    </div>
  );
}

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

  const [inviteRole, setInviteRole] = useState<Role>("volunteer");
  const [inviteSiteIds, setInviteSiteIds] = useState<string[]>([]);
  const [inviteActionTarget, setInviteActionTarget] = useState<{
    inv: Invitation;
    action: "approve" | "reject" | "revoke";
  } | null>(null);
  const [copied, setCopied] = useState<"token" | "link" | null>(null);

  const fallbackUsersRef = React.useRef(s.users);
  const fallbackInvitesRef = React.useRef(s.invitations);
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

  const visibleUsers = useMemo(
    () =>
      isAdmin
        ? usersData
        : usersData.filter(
            (u) => u.role !== "admin" && u.role !== "coordinator",
          ),
    [usersData, isAdmin],
  );

  const visibleInvites = useMemo(
    () =>
      isAdmin
        ? invitesData
        : invitesData.filter(
            (inv) => inv.role !== "admin" && inv.role !== "coordinator",
          ),
    [invitesData, isAdmin],
  );

  const allowedInviteRoles: readonly Role[] = isAdmin
    ? roles
    : (["volunteer", "point_manager", "shelter_staff"] as const);

  const inviteSiteKind = siteKindForRole(inviteRole);

  function openEdit(u: UserRecord) {
    setEditingUser(u);
    setEditSiteIds([...u.siteIds]);
  }

  function openRoleChange(u: UserRecord) {
    setRoleUser(u);
    setTargetRole(u.role);
    setRoleSiteIds([...u.siteIds]);
    setRoleReason("");
    setConfirmRoleOpen(false);
  }

  async function copyText(text: string, which: "token" | "link") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="stack">
      {inviteNotice && (
        <article className="invite-box">
          <div className="between">
            <h2>One-time invitation token</h2>
            <button
              type="button"
              className="ghost sm"
              onClick={onClearInviteNotice}
            >
              Dismiss
            </button>
          </div>
          <p>
            Save or share this token now. It is stored hashed and will not be
            shown again. Role: <b>{roleLabel[inviteNotice.role] || inviteNotice.role}</b>{" "}
            | Email: <b>{inviteNotice.email}</b> | Status:{" "}
            <Chip label={inviteNotice.status} />
          </p>
          <code className="token-code">{inviteNotice.token}</code>
          <div className="row mt-12">
            <button
              type="button"
              className="primary sm"
              onClick={() => copyText(inviteNotice.token, "token")}
            >
              {copied === "token" ? <Check /> : <Copy />}{" "}
              {copied === "token" ? "Token copied" : "Copy token"}
            </button>
            <button
              type="button"
              className="sm"
              onClick={() =>
                copyText(
                  `${location.origin}/login?invite=${encodeURIComponent(
                    inviteNotice.token,
                  )}`,
                  "link",
                )
              }
            >
              {copied === "link" ? <Check /> : <Copy />}{" "}
              {copied === "link" ? "Link copied" : "Copy accept link"}
            </button>
          </div>
        </article>
      )}

      <article>
        <div className="between">
          <h2>
            Team directory <span>{visibleUsers.length}</span>
          </h2>
          {loading && <small>Refreshing...</small>}
        </div>
        {!isAdmin && (
          <small className="mt-8">
            Coordinators manage volunteers, point managers, and shelter staff.
            Role changes, administrator accounts, and staff invite approvals
            require an administrator.
          </small>
        )}
        {loadError && <div className="warning">{loadError}</div>}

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
                      <small>
                        {u.id} | {u.email}
                        {u.phone ? ` | ${u.phone}` : ""}
                      </small>
                    </td>
                    <td>
                      <Chip label={roleLabel[u.role] || u.role} tone={u.role} />
                    </td>
                    <td>
                      <Chip label={u.status} />
                    </td>
                    <td>
                      {editKind ? (
                        <small>{siteNames(s.sites, u.siteIds)}</small>
                      ) : (
                        <small>All / Org-wide</small>
                      )}
                    </td>
                    <td>
                      <div className="row table-actions">
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() => openEdit(u)}
                        >
                          <Edit3 /> Edit
                        </button>
                        {isAdmin && !isSelf && (
                          <button
                            type="button"
                            className="sm"
                            disabled={busy}
                            onClick={() => openRoleChange(u)}
                          >
                            Change role
                          </button>
                        )}
                        {!isSelf && u.status === "active" && (
                          <button
                            type="button"
                            className="sm danger"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({
                                user: u,
                                nextStatus: "suspended",
                              })
                            }
                          >
                            Suspend
                          </button>
                        )}
                        {!isSelf && u.status !== "active" && (
                          <button
                            type="button"
                            className="sm"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({ user: u, nextStatus: "active" })
                            }
                          >
                            Reactivate
                          </button>
                        )}
                        {!isSelf && u.status !== "revoked" && (
                          <button
                            type="button"
                            className="sm danger"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({
                                user: u,
                                nextStatus: "revoked",
                              })
                            }
                          >
                            Revoke
                          </button>
                        )}
                        {isAdmin && (
                          <HistoryButton
                            onClick={() =>
                              setHistoryTarget({
                                title: `History - ${u.displayName || u.id}`,
                                entries: u.history,
                              })
                            }
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visibleUsers.length && (
          <EmptyState title="No users found in your scope" />
        )}
      </article>

      <div className="grid two">
        <article>
          <h2>
            <UserPlus /> Create invitation
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = values(form);
              await submit(
                "invite_create",
                {
                  email: String(f.email || "").trim(),
                  displayName: String(f.displayName || "").trim(),
                  role: inviteRole,
                  siteIds: inviteSiteKind ? inviteSiteIds : [],
                  expiresInHours: Number(f.expiresInHours || 72),
                  notes: String(f.notes || "").trim() || undefined,
                  ...(isAdmin
                    ? { requireApproval: f.requireApproval === "on" }
                    : {}),
                },
                form,
              );
              setInviteSiteIds([]);
            }}
          >
            <div className="pair">
              <label>
                Email
                <input name="email" type="email" required />
              </label>
              <label>
                Display name
                <input name="displayName" maxLength={80} required />
              </label>
            </div>
            <div className="pair">
              <Select
                name="role"
                label="Role"
                value={inviteRole}
                onChange={(v) => {
                  const r = v as Role;
                  setInviteRole(r);
                  setInviteSiteIds([]);
                }}
                options={allowedInviteRoles.map((r) => ({
                  value: r,
                  label: roleLabel[r] || r,
                }))}
              />
              <label>
                Expires in hours
                <input
                  name="expiresInHours"
                  type="number"
                  min={1}
                  max={168}
                  defaultValue={72}
                  required
                />
              </label>
            </div>
            {inviteSiteKind && (
              <div>
                <small className="mb-6">
                  Assigned{" "}
                  {inviteSiteKind === "point"
                    ? "collection points"
                    : "shelters"}
                </small>
                <SiteCheckboxList
                  sites={s.sites}
                  kind={inviteSiteKind}
                  selected={inviteSiteIds}
                  onChange={setInviteSiteIds}
                />
              </div>
            )}
            <label>
              Note (optional)
              <input name="notes" maxLength={300} />
            </label>
            {isAdmin ? (
              <label className="checkbox-row">
                <input type="checkbox" name="requireApproval" />
                <span>Require manual approval before acceptance</span>
              </label>
            ) : (
              (inviteRole === "point_manager" ||
                inviteRole === "shelter_staff") && (
                <small>
                  Staff invitations created by coordinators start as pending and
                  require administrator approval.
                </small>
              )
            )}
            <button className="primary" disabled={busy}>
              <Plus /> Create invitation
            </button>
          </form>
        </article>

        <article>
          <h2>
            Invitations <span>{visibleInvites.length}</span>
          </h2>
          {!visibleInvites.length ? (
            <EmptyState title="No invitations yet" />
          ) : (
            <div className="table-wrap mt-12">
              <table>
                <thead>
                  <tr>
                    <th>Invitee</th>
                    <th>Role / Sites</th>
                    <th>Status</th>
                    <th>Expires</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleInvites.map((inv) => {
                    const canApprove = isAdmin && inv.status === "pending";
                    const canReject =
                      (inv.status === "pending" ||
                        inv.status === "approved") &&
                      (isAdmin || inv.role === "volunteer");
                    const canRevoke =
                      (inv.status === "pending" ||
                        inv.status === "approved") &&
                      (isAdmin ||
                        (inv.role !== "admin" &&
                          inv.role !== "coordinator" &&
                          inv.createdBy === person.id));
                    return (
                      <tr key={inv.id}>
                        <td>
                          <b>{inv.displayName}</b>
                          <small>
                            {inv.email} | by {inv.createdBy}
                          </small>
                        </td>
                        <td>
                          <Chip
                            label={roleLabel[inv.role] || inv.role}
                            tone={inv.role}
                          />
                          {inv.siteIds.length > 0 && (
                            <small>{siteNames(s.sites, inv.siteIds)}</small>
                          )}
                        </td>
                        <td>
                          <Chip label={inv.status} />
                        </td>
                        <td>
                          <small>{formatDateTime(inv.expiresAt)}</small>
                        </td>
                        <td>
                          <div className="row table-actions">
                            {canApprove && (
                              <button
                                type="button"
                                className="primary sm"
                                disabled={busy}
                                onClick={() =>
                                  setInviteActionTarget({
                                    inv,
                                    action: "approve",
                                  })
                                }
                              >
                                Approve
                              </button>
                            )}
                            {canReject && (
                              <button
                                type="button"
                                className="sm danger"
                                disabled={busy}
                                onClick={() =>
                                  setInviteActionTarget({
                                    inv,
                                    action: "reject",
                                  })
                                }
                              >
                                Reject
                              </button>
                            )}
                            {canRevoke && (
                              <button
                                type="button"
                                className="sm"
                                disabled={busy}
                                onClick={() =>
                                  setInviteActionTarget({
                                    inv,
                                    action: "revoke",
                                  })
                                }
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>

      {editingUser && (
        <Modal
          title={`Edit user - ${editingUser.id}`}
          onClose={() => setEditingUser(null)}
        >
          <form
            onSubmit={async (e) => {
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
            }}
          >
            <label>
              Display name
              <input
                name="displayName"
                defaultValue={editingUser.displayName}
                maxLength={80}
                required
              />
            </label>
            <label>
              Phone
              <input
                name="phone"
                defaultValue={editingUser.phone || ""}
                maxLength={40}
              />
            </label>
            {siteKindForRole(editingUser.role) && (
              <div>
                <small className="mb-6">
                  Assigned{" "}
                  {siteKindForRole(editingUser.role) === "point"
                    ? "collection points"
                    : "shelters"}
                </small>
                <SiteCheckboxList
                  sites={s.sites}
                  kind={siteKindForRole(editingUser.role)!}
                  selected={editSiteIds}
                  onChange={setEditSiteIds}
                />
              </div>
            )}
            <label>
              Note / reason (optional)
              <input name="reason" maxLength={300} />
            </label>
            <button className="primary" disabled={busy}>
              Save user
            </button>
          </form>
        </Modal>
      )}

      {roleUser && !confirmRoleOpen && (
        <Modal
          title={`Change role - ${roleUser.id}`}
          onClose={() => setRoleUser(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmRoleOpen(true);
            }}
          >
            <p className="modal-copy">
              Current role:{" "}
              <Chip
                label={roleLabel[roleUser.role] || roleUser.role}
                tone={roleUser.role}
              />
            </p>
            <Select
              name="role"
              label="New role"
              value={targetRole}
              onChange={(val) => {
                const r = val as Role;
                setTargetRole(r);
                const k = siteKindForRole(r);
                if (!k) {
                  setRoleSiteIds([]);
                } else {
                  setRoleSiteIds(
                    roleUser.siteIds.filter((sid) =>
                      s.sites.some((st) => st.id === sid && st.kind === k),
                    ),
                  );
                }
              }}
              options={roles.map((r) => ({
                value: r,
                label: roleLabel[r] || r,
              }))}
            />
            {siteKindForRole(targetRole) && (
              <div>
                <small className="mb-6">
                  Assigned{" "}
                  {siteKindForRole(targetRole) === "point"
                    ? "collection points"
                    : "shelters"}
                </small>
                <SiteCheckboxList
                  sites={s.sites}
                  kind={siteKindForRole(targetRole)!}
                  selected={roleSiteIds}
                  onChange={setRoleSiteIds}
                />
              </div>
            )}
            <label>
              Reason (optional)
              <textarea
                rows={2}
                value={roleReason}
                onChange={(e) => setRoleReason(e.target.value)}
                maxLength={300}
              />
            </label>
            <button className="primary" disabled={busy}>
              Continue to confirmation
            </button>
          </form>
        </Modal>
      )}

      {roleUser && confirmRoleOpen && (
        <ConfirmDialog
          title="Confirm role change"
          description={`Change ${roleUser.displayName || roleUser.id} from ${roleLabel[roleUser.role] || roleUser.role} to ${roleLabel[targetRole] || targetRole}? In cloud mode, privilege elevations require a refreshed token.`}
          confirmLabel="Confirm role change"
          danger
          busy={busy}
          onCancel={() => setConfirmRoleOpen(false)}
          onConfirm={async () => {
            await submit("user_role", {
              userId: roleUser.id,
              role: targetRole,
              siteIds: siteKindForRole(targetRole) ? roleSiteIds : [],
              reason: roleReason.trim() || undefined,
            });
            setConfirmRoleOpen(false);
            setRoleUser(null);
          }}
        />
      )}

      {statusTarget && (
        <ConfirmDialog
          title={`${statusTarget.nextStatus === "active" ? "Reactivate" : statusTarget.nextStatus === "suspended" ? "Suspend" : "Revoke"} account`}
          description={`Set ${statusTarget.user.displayName || statusTarget.user.id} (${statusTarget.user.id}) to ${statusTarget.nextStatus}? Suspended and revoked users are blocked immediately.`}
          confirmLabel={
            statusTarget.nextStatus === "active"
              ? "Reactivate"
              : statusTarget.nextStatus === "suspended"
                ? "Suspend account"
                : "Revoke account"
          }
          danger={statusTarget.nextStatus !== "active"}
          requireReason={
            statusTarget.nextStatus === "active" ? "optional" : "required"
          }
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            await submit("user_status", {
              userId: statusTarget.user.id,
              status: statusTarget.nextStatus,
              reason,
            });
            setStatusTarget(null);
          }}
        />
      )}

      {inviteActionTarget && (
        <ConfirmDialog
          title={`${inviteActionTarget.action[0].toUpperCase() + inviteActionTarget.action.slice(1)} invitation`}
          description={`${inviteActionTarget.action} invitation for ${inviteActionTarget.inv.displayName} (${inviteActionTarget.inv.email}, ${roleLabel[inviteActionTarget.inv.role] || inviteActionTarget.inv.role})?`}
          confirmLabel={
            inviteActionTarget.action[0].toUpperCase() +
            inviteActionTarget.action.slice(1)
          }
          danger={inviteActionTarget.action !== "approve"}
          requireReason="optional"
          busy={busy}
          onCancel={() => setInviteActionTarget(null)}
          onConfirm={async (reason) => {
            await submit("invite_status", {
              invitationId: inviteActionTarget.inv.id,
              inviteAction: inviteActionTarget.action,
              reason,
            });
            setInviteActionTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer
          title={historyTarget.title}
          entries={historyTarget.entries}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}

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
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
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

  return (
    <div className="stack">
      <article>
        <div className="between">
          <h2>
            All sites <span>{s.sites.length}</span>
          </h2>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => setShowCreate(true)}
          >
            <Plus /> Add site
          </button>
        </div>

        <div className="table-wrap mt-12">
          <table>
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
              {s.sites.map((x) => {
                const st = x.status ?? "active";
                const counts = siteStats.get(x.id) || { lots: 0, needs: 0 };
                const canRestore =
                  st === "inactive" || (st === "archived" && isAdmin);
                return (
                  <tr key={x.id}>
                    <td>
                      <b>{x.name}</b>
                    </td>
                    <td>
                      <Chip
                        label={x.kind === "point" ? "Collection point" : "Shelter"}
                        tone={x.kind}
                      />
                    </td>
                    <td>
                      <Chip label={st} />
                    </td>
                    <td>
                      <b>{x.ward}</b>
                      <small>
                        {x.lat.toFixed(4)}, {x.lng.toFixed(4)}
                      </small>
                    </td>
                    <td>
                      <small>{x.address || "-"}</small>
                      {x.contact && <small>{x.contact}</small>}
                    </td>
                    <td>
                      <small>
                        {counts.lots} {counts.lots === 1 ? "lot" : "lots"} /{" "}
                        {counts.needs} {counts.needs === 1 ? "need" : "needs"}
                      </small>
                    </td>
                    <td>
                      <div className="row table-actions">
                        <button
                          type="button"
                          className="sm"
                          disabled={busy}
                          onClick={() => setEditing(x)}
                        >
                          <Edit3 /> Edit
                        </button>
                        {st === "active" && (
                          <button
                            type="button"
                            className="sm"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({
                                site: x,
                                nextStatus: "inactive",
                              })
                            }
                          >
                            Deactivate
                          </button>
                        )}
                        {canRestore && (
                          <button
                            type="button"
                            className="sm"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({ site: x, nextStatus: "active" })
                            }
                          >
                            Reactivate
                          </button>
                        )}
                        {isAdmin && st !== "archived" && (
                          <button
                            type="button"
                            className="sm danger"
                            disabled={busy}
                            onClick={() =>
                              setStatusTarget({
                                site: x,
                                nextStatus: "archived",
                              })
                            }
                          >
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
        {!s.sites.length && (
          <EmptyState
            title="No sites registered yet"
            description="Create a collection point or shelter to start dispatching."
          />
        )}
      </article>

      {showCreate && (
        <Modal title="Add site" onClose={() => setShowCreate(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = values(e.currentTarget);
              await submit("site", {
                kind: f.kind,
                name: String(f.name || "").trim(),
                ward: String(f.ward || "").trim(),
                lat: Number(f.lat),
                lng: Number(f.lng),
                address: String(f.address || "").trim() || undefined,
                contact: String(f.contact || "").trim() || undefined,
              });
              setShowCreate(false);
            }}
          >
            <Select
              name="kind"
              label="Site type"
              options={[
                { value: "point", label: "Collection point" },
                { value: "shelter", label: "Shelter" },
              ]}
            />
            <label>
              Name
              <input name="name" maxLength={70} required />
            </label>
            <label>
              Ward
              <input name="ward" maxLength={60} required />
            </label>
            <div className="pair">
              <label>
                Latitude (-90 to 90)
                <input
                  name="lat"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  placeholder="28.55"
                  required
                />
              </label>
              <label>
                Longitude (-180 to 180)
                <input
                  name="lng"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  placeholder="77.22"
                  required
                />
              </label>
            </div>
            <label>
              Address (optional)
              <input name="address" maxLength={200} />
            </label>
            <label>
              Contact (optional)
              <input name="contact" maxLength={120} />
            </label>
            <button className="primary" disabled={busy}>
              Save site
            </button>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal
          title={`Edit site - ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          {(() => {
            const counts = siteStats.get(editing.id) || { lots: 0, needs: 0 };
            const hasRefs = counts.lots > 0 || counts.needs > 0;
            return (
              <form
                onSubmit={async (e) => {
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
                    reason: String(f.reason || "").trim() || undefined,
                  });
                  setEditing(null);
                }}
              >
                <Select
                  name="kind"
                  label={
                    hasRefs
                      ? "Site type (locked while lots or needs exist)"
                      : "Site type"
                  }
                  value={editing.kind}
                  disabled={hasRefs}
                  options={[
                    { value: "point", label: "Collection point" },
                    { value: "shelter", label: "Shelter" },
                  ]}
                />
                <label>
                  Name
                  <input
                    name="name"
                    defaultValue={editing.name}
                    maxLength={70}
                    required
                  />
                </label>
                <label>
                  Ward
                  <input
                    name="ward"
                    defaultValue={editing.ward}
                    maxLength={60}
                    required
                  />
                </label>
                <div className="pair">
                  <label>
                    Latitude (-90 to 90)
                    <input
                      name="lat"
                      type="number"
                      step="any"
                      min={-90}
                      max={90}
                      defaultValue={editing.lat}
                      required
                    />
                  </label>
                  <label>
                    Longitude (-180 to 180)
                    <input
                      name="lng"
                      type="number"
                      step="any"
                      min={-180}
                      max={180}
                      defaultValue={editing.lng}
                      required
                    />
                  </label>
                </div>
                <label>
                  Address
                  <input
                    name="address"
                    defaultValue={editing.address || ""}
                    maxLength={200}
                  />
                </label>
                <label>
                  Contact
                  <input
                    name="contact"
                    defaultValue={editing.contact || ""}
                    maxLength={120}
                  />
                </label>
                <label>
                  Update note / reason (optional)
                  <input name="reason" maxLength={300} />
                </label>
                <button className="primary" disabled={busy}>
                  Save changes
                </button>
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
          confirmLabel={
            statusTarget.nextStatus === "active"
              ? "Reactivate site"
              : statusTarget.nextStatus === "inactive"
                ? "Deactivate site"
                : "Archive site"
          }
          danger={statusTarget.nextStatus !== "active"}
          requireReason={
            statusTarget.nextStatus === "archived" ? "required" : "optional"
          }
          busy={busy}
          onCancel={() => setStatusTarget(null)}
          onConfirm={async (reason) => {
            await submit("site_status", {
              site: statusTarget.site.id,
              status: statusTarget.nextStatus,
              reason,
            });
            setStatusTarget(null);
          }}
        />
      )}

      {historyTarget && (
        <HistoryDrawer
          title={`Site history - ${historyTarget.name}`}
          entries={historyTarget.history}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
}

export function AuditView({ s }: { s: State }) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<"all" | AuditCategory>("all");
  const [verify, setVerify] = useState<{
    errors: string[];
    version: number;
    checkedAt: number;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState("");

  const runVerify = useCallback(async () => {
    setVerifying(true);
    setVerifyError("");
    try {
      const result = await fetchAuditVerify();
      setVerify(result);
    } catch (e: any) {
      setVerifyError(e.message || "Could not verify ledger");
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    runVerify();
  }, [runVerify]);

  const filteredEvents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return s.events.filter((x) => {
      const cat = x.category ?? "ops";
      if (category !== "all" && cat !== category) return false;
      if (!q) return true;
      return JSON.stringify(x).toLowerCase().includes(q);
    });
  }, [s.events, filter, category]);

  function downloadSnapshot() {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        verify,
        state: s,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `blanket-run-audit-v${s.version}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <div className="stack">
      <article>
        <div className="between">
          <h2>
            <ShieldCheck />{" "}
            {verify
              ? verify.errors.length
                ? `${verify.errors.length} invariant error(s)`
                : "All 6 checks passed"
              : "Integrity check"}{" "}
            <span>v{verify?.version ?? s.version}</span>
          </h2>
          <div className="row">
            <button type="button" disabled={verifying} onClick={runVerify}>
              {verifying ? "Verifying..." : "Verify integrity"}
            </button>
            <button type="button" onClick={downloadSnapshot}>
              <Download /> Download snapshot
            </button>
          </div>
        </div>
        {verify && (
          <small className="mt-8">
            Last verified: {formatDateTime(verify.checkedAt)}
            {verify.errors.length > 0 && ` | ${verify.errors.join(", ")}`}
          </small>
        )}
        {verifyError && <div className="warning">{verifyError}</div>}
      </article>

      <article>
        <div className="between">
          <h2>
            Audit events <span>{filteredEvents.length}</span>
          </h2>
          <div className="tabs" role="tablist" aria-label="Audit categories">
            {(["all", "ops", "security"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                className={category === cat ? "tab active" : "tab"}
                onClick={() => setCategory(cat)}
              >
                {cat === "all" ? "All" : cat === "ops" ? "Ops" : "Security"}
              </button>
            ))}
          </div>
        </div>
        <input
          className="mt-12"
          placeholder="Filter by event, ID, operation, or actor"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className="audit-list mt-12">
          {filteredEvents.map((x) => (
            <section key={x.id}>
              <div className="between">
                <small>
                  {formatDateTime(x.time)} | {x.user}
                  {x.resource ? ` | ${x.resource}` : ""}
                </small>
                <Chip label={x.category ?? "ops"} />
              </div>
              <b>{x.detail}</b>
              {x.reason && <small>Reason: {x.reason}</small>}
            </section>
          ))}
        </div>
        {!filteredEvents.length && (
          <EmptyState title="No matching audit events" />
        )}
      </article>
    </div>
  );
}
