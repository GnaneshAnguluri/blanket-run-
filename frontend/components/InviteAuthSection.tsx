import React from "react";
import { ArrowRight } from "lucide-react";
import { type InvitationPreview } from "../api";
import { useI18n } from "../i18n/context";
import {
  PasswordChecklist,
  PasswordInput,
  StatusBadge,
  passwordChecks,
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
  const { t, roleName, statusName, formatLocaleDate } = useI18n();
  return (
    <div className="stack-sm">
      <label>
        {t("Invitation token", "आमंत्रण टोकन")}
        <input
          value={inviteToken}
          onChange={(e) => onTokenChange(e.target.value)}
          placeholder={t("Paste one-time invitation token", "एक-बार का आमंत्रण टोकन पेस्ट करें")}
          disabled={busy}
        />
      </label>
      <button
        type="button"
        disabled={busy || !inviteToken.trim()}
        onClick={onPreview}
      >
        {busy && !invitePreview
          ? t("Checking...", "जाँच हो रही है...")
          : t("Preview invitation", "आमंत्रण देखें")}
      </button>
      {invitePreview && (
        <div className="invite-summary">
          <div className="between">
            <b>{t("Invitation details", "आमंत्रण विवरण")}</b>
            <StatusBadge label={invitePreview.status} />
          </div>
          <div className="meta-grid">
            <div>
              <small>{t("Workspace", "कार्यक्षेत्र")}</small>
              <b>{invitePreview.scope}</b>
            </div>
            <div>
              <small>{t("Role", "भूमिका")}</small>
              <StatusBadge
                label={roleName(invitePreview.role)}
                tone={invitePreview.role}
              />
            </div>
            <div>
              <small>{t("Assigned sites", "सौंपे गए स्थल")}</small>
              <b>{invitePreview.siteCount}</b>
            </div>
            <div>
              <small>{t("Expires", "समाप्ति")}</small>
              <b>
                {formatLocaleDate(invitePreview.expiresAt, {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </b>
            </div>
          </div>
          {invitePreview.status === "pending" && (
            <div className="warning">
              {t(
                "Awaiting administrator approval before acceptance.",
                "स्वीकृति से पहले प्रशासक की मंज़ूरी की प्रतीक्षा है।",
              )}
            </div>
          )}
          {invitePreview.status !== "pending" &&
            invitePreview.status !== "approved" && (
              <div className="warning">
                {t(
                  `This invitation is ${invitePreview.status} and cannot be used.`,
                  `यह आमंत्रण ${statusName(invitePreview.status)} है और उपयोग नहीं किया जा सकता।`,
                )}
              </div>
            )}
          {invitePreview.status === "approved" && (
            <form onSubmit={onAccept}>
              <label>
                {t("Choose username", "उपयोगकर्ता नाम चुनें")}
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
                {t("Display name (optional)", "प्रदर्शित नाम (वैकल्पिक)")}
                <input name="displayName" maxLength={80} />
              </label>
              <PasswordInput
                name="password"
                label={t("Password", "पासवर्ड")}
                minLength={10}
                value={invitePassword}
                onChange={onPasswordChange}
                autoComplete="new-password"
                required
              />
              <PasswordChecklist checks={passwordChecks(invitePassword)} />
              <button className="primary" disabled={busy}>
                {busy
                  ? t("Activating...", "सक्रिय हो रहा है...")
                  : t("Accept and sign in", "स्वीकार करें और साइन इन करें")}{" "}
                <ArrowRight />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
