import React from "react";
import { ArrowRight } from "lucide-react";
import { type InvitationPreview } from "../api";
import {
  PasswordChecklist,
  PasswordInput,
  StatusBadge,
  formatDateTime,
  passwordChecks,
  roleLabel,
} from "./Shared";

export function InviteAuthSection({
  inviteToken,
  onTokenChange,
  invitePreview,
  invitePassword,
  onPasswordChange,
  busy,
  onPreview,
  onAccept,
}: {
  inviteToken: string;
  onTokenChange: (val: string) => void;
  invitePreview: InvitationPreview | null;
  invitePassword: string;
  onPasswordChange: (val: string) => void;
  busy: boolean;
  onPreview: () => void;
  onAccept: (e: React.FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="stack-sm">
      <label>
        Invitation token
        <input
          value={inviteToken}
          onChange={(e) => onTokenChange(e.target.value)}
          placeholder="Paste one-time invitation token"
          disabled={busy}
        />
      </label>
      <button
        type="button"
        disabled={busy || !inviteToken.trim()}
        onClick={onPreview}
      >
        {busy && !invitePreview ? "Checking..." : "Preview invitation"}
      </button>
      {invitePreview && (
        <div className="invite-summary">
          <div className="between">
            <b>Invitation details</b>
            <StatusBadge label={invitePreview.status} />
          </div>
          <div className="meta-grid">
            <div>
              <small>Workspace</small>
              <b>{invitePreview.scope}</b>
            </div>
            <div>
              <small>Role</small>
              <StatusBadge
                label={roleLabel[invitePreview.role] || invitePreview.role}
                tone={invitePreview.role}
              />
            </div>
            <div>
              <small>Assigned sites</small>
              <b>{invitePreview.siteCount}</b>
            </div>
            <div>
              <small>Expires</small>
              <b>{formatDateTime(invitePreview.expiresAt)}</b>
            </div>
          </div>
          {invitePreview.status === "pending" && (
            <div className="warning">
              Awaiting administrator approval before acceptance.
            </div>
          )}
          {invitePreview.status !== "pending" &&
            invitePreview.status !== "approved" && (
              <div className="warning">
                This invitation is {invitePreview.status} and cannot be used.
              </div>
            )}
          {invitePreview.status === "approved" && (
            <form onSubmit={onAccept}>
              <label>
                Choose username
                <input
                  name="user"
                  minLength={3}
                  maxLength={32}
                  pattern="[a-zA-Z0-9._-]{3,32}"
                  autoComplete="username"
                  required
                />
              </label>
              <label>
                Display name (optional)
                <input name="displayName" maxLength={80} />
              </label>
              <PasswordInput
                name="password"
                label="Password"
                minLength={10}
                value={invitePassword}
                onChange={onPasswordChange}
                autoComplete="new-password"
                required
              />
              <PasswordChecklist checks={passwordChecks(invitePassword)} />
              <button className="primary" disabled={busy}>
                {busy ? "Activating..." : "Accept and sign in"} <ArrowRight />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
