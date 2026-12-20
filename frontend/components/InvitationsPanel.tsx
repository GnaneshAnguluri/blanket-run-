import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Plus, UserPlus } from "lucide-react";
import {
  type Invitation,
  type Person,
  type Role,
  type State,
  roles,
} from "../../packages/shared";
import { useI18n } from "../i18n/context";
import type { InviteNotice, SubmitFn } from "./AdminViews";
import {
  ConfirmDialog, EmptyState, Select, SiteCheckboxList, StatusBadge,
  siteKindForRole, siteNames, values,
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
  const { t, hi, roleName, statusName, formatLocaleDate } = useI18n();
  const [inviteRole, setInviteRole] = useState<Role>("volunteer");
  const [inviteSiteIds, setInviteSiteIds] = useState<string[]>([]);
  const [inviteActionTarget, setInviteActionTarget] = useState<{
    inv: Invitation;
    action: "approve" | "reject" | "revoke";
  } | null>(null);
  const [copied, setCopied] = useState<"token" | "link" | null>(null);
  const copyTimerRef = useRef<number | undefined>(undefined);
  const safeInvites = Array.isArray(visibleInvites) ? visibleInvites : [];

  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);

  const allowedInviteRoles: readonly Role[] = isAdmin
    ? roles
    : (["volunteer", "point_manager", "shelter_staff"] as const);
  const inviteSiteKind = siteKindForRole(inviteRole);

  const actionLabel = (a: "approve" | "reject" | "revoke") =>
    a === "approve"
      ? t("Approve", "स्वीकृत करें")
      : a === "reject"
        ? t("Reject", "अस्वीकृत करें")
        : t("Revoke", "निरस्त करें");

  async function copyText(text: string, which: "token" | "link") {
    try {
      await navigator.clipboard.writeText(text);
      window.clearTimeout(copyTimerRef.current);
      setCopied(which);
      copyTimerRef.current = window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <>
      {inviteNotice && (
        <article className="invite-box">
          <div className="between">
            <h2>{t("One-time invitation token", "एक बार उपयोग वाला आमंत्रण टोकन")}</h2>
            <button type="button" className="ghost sm" onClick={onClearInviteNotice}>
              {t("Dismiss", "बंद करें")}
            </button>
          </div>
          <small className="mt-4">
            {t("Save or share this token now. It is stored hashed and will not be shown again.", "इस टोकन को अभी सहेजें या साझा करें। यह हैश रूप में सहेजा जाता है और दोबारा नहीं दिखाया जाएगा।")}{" "}
            {t("Role", "भूमिका")}: <b>{roleName(inviteNotice.role)}</b> · {t("Email", "ईमेल")}:{" "}
            <b>{inviteNotice.email}</b> · <StatusBadge label={statusName(inviteNotice.status)} tone={inviteNotice.status} />
          </small>
          <code className="token-code mt-8">{inviteNotice.token}</code>
          <div className="row mt-12">
            <button type="button" className="primary sm" onClick={() => copyText(inviteNotice.token, "token")}>
              {copied === "token" ? <Check /> : <Copy />}{" "}
              {copied === "token" ? t("Token copied", "टोकन कॉपी हो गया") : t("Copy token", "टोकन कॉपी करें")}
            </button>
            <button type="button" className="sm" onClick={() => copyText(`${location.origin}/invite?invite=${encodeURIComponent(inviteNotice.token)}`, "link")}>
              {copied === "link" ? <Check /> : <Copy />}{" "}
              {copied === "link" ? t("Link copied", "लिंक कॉपी हो गया") : t("Copy accept link", "स्वीकार लिंक कॉपी करें")}
            </button>
          </div>
        </article>
      )}

      <div className="grid two">
        <article>
          <div className="panel-header">
            <h2><UserPlus /> {t("Create invitation", "आमंत्रण बनाएँ")}</h2>
          </div>
          <form onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = values(form);
            const ok = await submit(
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
            if (ok) setInviteSiteIds([]);
          }}>
            <div className="pair">
              <label>{t("Email", "ईमेल")}<input name="email" type="email" required /></label>
              <label>{t("Display name", "प्रदर्शित नाम")}<input name="displayName" maxLength={80} required /></label>
            </div>
            <div className="pair">
              <Select
                name="role"
                label={t("Role", "भूमिका")}
                value={inviteRole}
                onChange={(v) => { setInviteRole(v as Role); setInviteSiteIds([]); }}
                options={allowedInviteRoles.map((r) => ({ value: r, label: roleName(r) }))}
              />
              <label>{t("Expires in hours", "घंटों में समाप्त")}<input name="expiresInHours" type="number" min={1} max={168} defaultValue={72} required /></label>
            </div>
            {inviteSiteKind && (
              <div>
                <small className="mb-6">{inviteSiteKind === "point" ? t("Assigned collection points", "निर्दिष्ट संग्रह केंद्र") : t("Assigned shelters", "निर्दिष्ट आश्रय स्थल")}</small>
                <SiteCheckboxList sites={s.sites} kind={inviteSiteKind} selected={inviteSiteIds} onChange={setInviteSiteIds} />
              </div>
            )}
            <label>{t("Note (optional)", "टिप्पणी (वैकल्पिक)")}<input name="notes" maxLength={300} /></label>
            {isAdmin ? (
              <label className="checkbox-row">
                <input type="checkbox" name="requireApproval" />
                <span>{t("Require manual approval before acceptance", "स्वीकृति से पहले मैन्युअल अनुमोदन आवश्यक")}</span>
              </label>
            ) : (
              (inviteRole === "point_manager" || inviteRole === "shelter_staff") && (
                <small>{t("Staff invitations created by coordinators require administrator approval.", "समन्वयकों द्वारा बनाए गए कर्मी आमंत्रणों के लिए प्रशासक की स्वीकृति आवश्यक है।")}</small>
              )
            )}
            <button className="primary" disabled={busy}><Plus /> {t("Create invitation", "आमंत्रण बनाएँ")}</button>
          </form>
        </article>

        <article>
          <div className="panel-header">
            <h2>{t("Invitations", "आमंत्रण")} <span className="count-pill">{safeInvites.length}</span></h2>
          </div>
          {!safeInvites.length ? (
            <EmptyState title={t("No invitations yet", "अभी तक कोई आमंत्रण नहीं")} />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t("Invitee", "आमंत्रित व्यक्ति")}</th>
                    <th>{t("Role / Sites", "भूमिका / स्थल")}</th>
                    <th>{t("Status", "स्थिति")}</th>
                    <th>{t("Expires", "समाप्ति")}</th>
                    <th>{t("Actions", "कार्रवाई")}</th>
                  </tr>
                </thead>
                <tbody>
                  {safeInvites.map((inv) => {
                    const invSiteIds = Array.isArray(inv.siteIds) ? inv.siteIds : [];
                    const canApprove = isAdmin && inv.status === "pending";
                    const canReject = (inv.status === "pending" || inv.status === "approved") && (isAdmin || inv.role === "volunteer");
                    const canRevoke = (inv.status === "pending" || inv.status === "approved") && (isAdmin || (inv.role !== "admin" && inv.role !== "coordinator" && inv.createdBy === person.id));
                    return (
                      <tr key={inv.id}>
                        <td><b>{inv.displayName}</b><small>{inv.email} · {t("by", "द्वारा")} {inv.createdBy}</small></td>
                        <td>
                          <StatusBadge label={roleName(inv.role)} tone={inv.role} />
                          {invSiteIds.length > 0 && <small>{siteNames(s.sites, invSiteIds, t("All / None", "सभी / कोई नहीं"))}</small>}
                        </td>
                        <td><StatusBadge label={statusName(inv.status)} tone={inv.status} /></td>
                        <td className="tabular"><small>{formatLocaleDate(inv.expiresAt, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td>
                        <td>
                          <div className="row table-actions">
                            {canApprove && <button type="button" className="primary sm" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "approve" })}>{actionLabel("approve")}</button>}
                            {canReject && <button type="button" className="sm danger" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "reject" })}>{actionLabel("reject")}</button>}
                            {canRevoke && <button type="button" className="sm" disabled={busy} onClick={() => setInviteActionTarget({ inv, action: "revoke" })}>{actionLabel("revoke")}</button>}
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
          title={hi ? `आमंत्रण ${actionLabel(inviteActionTarget.action)}` : `${inviteActionTarget.action[0].toUpperCase() + inviteActionTarget.action.slice(1)} invitation`}
          description={
            hi
              ? `${inviteActionTarget.inv.displayName} (${inviteActionTarget.inv.email}, ${roleName(inviteActionTarget.inv.role)}) का आमंत्रण ${actionLabel(inviteActionTarget.action)}?`
              : `${inviteActionTarget.action} invitation for ${inviteActionTarget.inv.displayName} (${inviteActionTarget.inv.email}, ${roleName(inviteActionTarget.inv.role)})?`
          }
          confirmLabel={actionLabel(inviteActionTarget.action)}
          danger={inviteActionTarget.action !== "approve"}
          requireReason="optional"
          busy={busy}
          onCancel={() => setInviteActionTarget(null)}
          onConfirm={async (reason) => {
            if (await submit("invite_status", { invitationId: inviteActionTarget.inv.id, inviteAction: inviteActionTarget.action, reason })) {
              setInviteActionTarget(null);
            }
          }}
        />
      )}
    </>
  );
}
