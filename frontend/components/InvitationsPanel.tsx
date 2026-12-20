import React, { useState } from "react";
import { Check, Copy, Plus, UserPlus } from "lucide-react";
import {
  type Invitation,
  type Person,
  type Role,
  type State,
  roles,
} from "../../packages/shared";
import type { InviteNotice, SubmitFn } from "./AdminViews";
import {
  ConfirmDialog,
  EmptyState,
  Select,
  SiteCheckboxList,
  StatusBadge,
  formatDateTime,
  roleLabel,
  siteKindForRole,
  siteNames,
  values,
} from "./Shared";

export function InvitationsPanel({
  s,
  person,
  isAdmin,
  busy,
  submit,
  visibleInvites,
  inviteNotice,
  onClearInviteNotice,
}: {
  s: State;
  person: Person;
  isAdmin: boolean;
  busy: boolean;
  submit: SubmitFn;
  visibleInvites: Invitation[];
  inviteNotice: InviteNotice | null;
  onClearInviteNotice: () => void;
}) {
  const [inviteRole, setInviteRole] = useState<Role>("volunteer");
  const [inviteSiteIds, setInviteSiteIds] = useState<string[]>([]);
  const [inviteActionTarget, setInviteActionTarget] = useState<{
    inv: Invitation;
    action: "approve" | "reject" | "revoke";
  } | null>(null);
  const [copied, setCopied] = useState<"token" | "link" | null>(null);

  const allowedInviteRoles: readonly Role[] = isAdmin
    ? roles
    : (["volunteer", "point_manager", "shelter_staff"] as const);
  const inviteSiteKind = siteKindForRole(inviteRole);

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
    <>
      {inviteNotice && (
        <article className="invite-box">
          <div className="between">
            <h2>One-time invitation token</h2>
            <button type="button" className="ghost sm" onClick={onClearInviteNotice}>
              Dismiss
            </button>
          </div>
          <small className="mt-4">
            Save or share this token now. It is stored hashed and will not be shown again.{" "}
            Role: <b>{roleLabel[inviteNotice.role] || inviteNotice.role}</b> · Email:{" "}
            <b>{inviteNotice.email}</b> · <StatusBadge label={inviteNotice.status} />
          </small>
          <code className="token-code mt-8">{inviteNotice.token}</code>
          <div className="row mt-12">
            <button type="button" className="primary sm" onClick={() => copyText(inviteNotice.token, "token")}>
              {copied === "token" ? <Check /> : <Copy />}{" "}
              {copied === "token" ? "Token copied" : "Copy token"}
            </button>
            <button type="button" className="sm" onClick={() => copyText(`${location.origin}/login?invite=${encodeURIComponent(inviteNotice.token)}`, "link")}>
              {copied === "link" ? <Check /> : <Copy />}{" "}
              {copied === "link" ? "Link copied" : "Copy accept link"}
            </button>
          </div>
        </article>
      )}

      <div className="grid two">
        <article>
          <div className="panel-header">
            <h2><UserPlus /> Create invitation</h2>
          </div>
          <form onSubmit={async (e) => {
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
                ...(isAdmin ? { requireApproval: f.requireApproval === "on" } : {}),
              },
              form,
            );
            setInviteSiteIds([]);
          }}>
            <div className="pair">
              <label>Email<input name="email" type="email" required /></label>
              <label>Display name<input name="displayName" maxLength={80} required /></label>
            </div>
            <div className="pair">
              <Select
                name="role"
                label="Role"
                value={inviteRole}
                onChange={(v) => { setInviteRole(v as Role); setInviteSiteIds([]); }}
                options={allowedInviteRoles.map((r) => ({ value: r, label: roleLabel[r] || r }))}
              />
              <label>Expires in hours<input name="expiresInHours" type="number" min={1} max={168} defaultValue={72} required /></label>
            </div>
            {inviteSiteKind && (
              <div>
                <small className="mb-6">Assigned {inviteSiteKind === "point" ? "collection points" : "shelters"}</small>
                <SiteCheckboxList sites={s.sites} kind={inviteSiteKind} selected={inviteSiteIds} onChange={setInviteSiteIds} />
              </div>
            )}
            <label>Note (optional)<input name="notes" maxLength={300} /></label>
            {isAdmin ? (
              <label className="checkbox-row">
                <input type="checkbox" name="requireApproval" />
                <span>Require manual approval before acceptance</span>
              </label>
            ) : (
              (inviteRole === "point_manager" || inviteRole === "shelter_staff") && (
                <small>Staff invitations created by coordinators require administrator approval.</small>
              )
            )}
            <button className="primary" disabled={busy}><Plus /> Create invitation</button>
          </form>
        </article>

        <article>
          <div className="panel-header">
            <h2>Invitations <span className="count-pill">{visibleInvites.length}</span></h2>
          </div>
          {!visibleInvites.length ? (
            <EmptyState title="No invitations yet" />
          ) : (
            <div className="table-wrap">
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
                    const canReject = (inv.status === "pending" || inv.status === "approved") && (isAdmin || inv.role === "volunteer");
                    const canRevoke = (inv.status === "pending" || inv.status === "approved") && (isAdmin || (inv.role !== "admin" && inv.role !== "coordinator" && inv.createdBy === person.id));
                    return (
                      <tr key={inv.id}>
                        <td><b>{inv.displayName}</b><small>{inv.email} · by {inv.createdBy}</small></td>
                        <td>
                          <StatusBadge label={roleLabel[inv.role] || inv.role} tone={inv.role} />
                          {inv.siteIds.length > 0 && <small>{siteNames(s.sites, inv.siteIds)}</small>}
                        </td>
                        <td><StatusBadge label={inv.status} /></td>
                        <td className="tabular"><small>{formatDateTime(inv.expiresAt)}</small></td>
                        <td>
                          <div className="row table-actions">
                            {canApprove && <button type="button" className="primary sm" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "approve" })}>Approve</button>}
                            {canReject && <button type="button" className="sm danger" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "reject" })}>Reject</button>}
                            {canRevoke && <button type="button" className="sm" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "revoke" })}>Revoke</button>}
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

      {inviteActionTarget && (
        <ConfirmDialog
          title={`${inviteActionTarget.action[0].toUpperCase() + inviteActionTarget.action.slice(1)} invitation`}
          description={`${inviteActionTarget.action} invitation for ${inviteActionTarget.inv.displayName} (${inviteActionTarget.inv.email}, ${roleLabel[inviteActionTarget.inv.role] || inviteActionTarget.inv.role})?`}
          confirmLabel={inviteActionTarget.action[0].toUpperCase() + inviteActionTarget.action.slice(1)}
          danger={inviteActionTarget.action !== "approve"}
          requireReason="optional"
          busy={busy}
          onCancel={() => setInviteActionTarget(null)}
          onConfirm={async (reason) => {
            await submit("invite_status", { invitationId: inviteActionTarget.inv.id, inviteAction: inviteActionTarget.action, reason });
            setInviteActionTarget(null);
          }}
        />
      )}
    </>
  );
}
