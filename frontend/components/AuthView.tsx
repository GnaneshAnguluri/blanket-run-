import React, { useMemo, useState } from "react";
import { ArrowRight, KeyRound, Snowflake, UserPlus } from "lucide-react";
import {
  acceptInvitationApi,
  guestLogin,
  local,
  localUsers,
  login,
  previewInvitation,
  publicSignupEnabled,
  signup,
  type InvitationPreview,
} from "../api";
import {
  PasswordChecklist,
  PasswordInput,
  Select,
  isStrongPassword,
  passwordChecks,
  values,
} from "./Shared";
import { InviteAuthSection } from "./InviteAuthSection";
import { ThemeToggleButton } from "./ui/ThemeToggle";
import { useTheme } from "./ui/useTheme";

type AuthMode = "signin" | "signup" | "invite";

export function AuthView({
  onAuthenticated,
  initialNotice = "",
}: {
  onAuthenticated: () => void;
  initialNotice?: string;
}) {
  const initialInvite = useMemo(() => {
    try {
      return new URLSearchParams(location.search).get("invite") || "";
    } catch {
      return "";
    }
  }, []);

  const [mode, setMode] = useState<AuthMode>(
    initialInvite ? "invite" : "signin",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const [prefillUser, setPrefillUser] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [inviteToken, setInviteToken] = useState(initialInvite);
  const [invitePreview, setInvitePreview] = useState<InvitationPreview | null>(
    null,
  );
  const [invitePassword, setInvitePassword] = useState("");
  const { theme, toggleTheme } = useTheme();

  function switchMode(next: AuthMode) {
    if (busy) return;
    setError("");
    setNotice("");
    setMode(next);
  }

  async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = values(e.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await login(
        String(f.user || ""),
        String(f.password || ""),
        String(f.newpass || ""),
      );
      if (!local) {
        history.replaceState({}, "", "/");
        onAuthenticated();
      }
    } catch (err: any) {
      setError(err.message || "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !publicSignupEnabled) return;
    const f = values(e.currentTarget);
    const uname = String(f.user || "").trim();
    const email = String(f.email || "").trim();
    const pw = String(f.password || "");
    if (!isStrongPassword(pw)) {
      setError(
        "Password must be at least 10 characters with uppercase, lowercase, number, and symbol.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    let created = false;
    try {
      await signup({ username: uname, email, password: pw });
      created = true;
      await login(uname, pw, "");
      history.replaceState({}, "", "/");
      onAuthenticated();
    } catch (err: any) {
      if (created) {
        setPrefillUser(uname);
        setSignupPassword("");
        setMode("signin");
        setNotice("Account created. Sign in with your new username and password.");
      } else {
        setError(err.message || "Could not create account");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewInvite() {
    if (busy) return;
    const token = inviteToken.trim();
    if (!token) {
      setError("Paste your invitation token first.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setInvitePreview(null);
    try {
      setInvitePreview(await previewInvitation(token));
    } catch (err: any) {
      setError(err.message || "Could not preview invitation");
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !invitePreview || invitePreview.status !== "approved") return;
    const f = values(e.currentTarget);
    const uname = String(f.user || "").trim();
    const displayName = String(f.displayName || "").trim();
    const pw = String(f.password || "");
    if (!isStrongPassword(pw)) {
      setError(
        "Password must be at least 10 characters with uppercase, lowercase, number, and symbol.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    let accepted = false;
    try {
      await acceptInvitationApi({
        token: inviteToken.trim(),
        username: uname,
        password: pw,
        displayName: displayName || undefined,
      });
      accepted = true;
      await login(uname, pw, "");
      if (!local) {
        history.replaceState({}, "", "/");
        onAuthenticated();
      }
    } catch (err: any) {
      if (accepted) {
        setPrefillUser(uname);
        setInvitePassword("");
        setMode("signin");
        setNotice("Invitation accepted. Sign in with your new credentials.");
      } else {
        setError(err.message || "Could not accept invitation");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGuest() {
    if (busy || local) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await guestLogin();
      history.replaceState({}, "", "/");
      onAuthenticated();
    } catch (err: any) {
      setError(err.message || "Guest demo unavailable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="auth-card">
        <div className="between">
          <div className="brand-mark" style={{ color: "var(--text)" }}>
            <span className="brand-icon" aria-hidden="true">
              <Snowflake />
            </span>
            <span className="brand-copy">
              <span>Blanket Run</span>
              <small style={{ color: "var(--text-secondary)" }}>
                Winter Relief Dispatch
              </small>
            </span>
          </div>
          <ThemeToggleButton theme={theme} onToggle={toggleTheme} compact />
        </div>

        <div>
          <h1>{mode === "signin" ? (local ? "Choose demo profile" : "Sign in") : mode === "signup" ? "Create volunteer account" : "Accept invitation"}</h1>
          <small className="mt-4">Role-scoped access for shelters, collection hubs, and volunteers.</small>
        </div>

        <div className="tabs auth-tabs" role="tablist" aria-label="Authentication modes">
          <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "tab active" : "tab"} disabled={busy} onClick={() => switchMode("signin")}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "tab active" : "tab"} disabled={busy || !publicSignupEnabled} title={!publicSignupEnabled ? "Public volunteer signup is disabled in this environment" : undefined} onClick={() => switchMode("signup")}><UserPlus /> Sign up</button>
          <button type="button" role="tab" aria-selected={mode === "invite"} className={mode === "invite" ? "tab active" : "tab"} disabled={busy} onClick={() => switchMode("invite")}><KeyRound /> Invite</button>
        </div>

        {notice && <div className="notice">{notice}</div>}
        {error && <div className="warning" role="alert">{error}</div>}

        {mode === "signin" && (
          <form onSubmit={handleSignIn}>
            {local ? (
              <>
                <Select label="Local demo profile" name="user" value={prefillUser || localUsers[0].id} options={localUsers.map((u) => ({ value: u.id, label: u.label }))} />
                <small>Test all 5 operational roles plus a suspended account locally.</small>
              </>
            ) : (
              <>
                <label>Username<input name="user" defaultValue={prefillUser} autoComplete="username" required /></label>
                <PasswordInput name="password" label="Password" autoComplete="current-password" required />
                <PasswordInput name="newpass" label="Permanent password (first login only)" autoComplete="new-password" />
              </>
            )}
            <button className="primary" disabled={busy}>{busy ? "Signing in..." : "Open workspace"} <ArrowRight /></button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignup}>
            {!publicSignupEnabled && (
              <div className="warning">Public volunteer signup is disabled in this environment. Use an invitation token or choose a local profile.</div>
            )}
            <label>Username<input name="user" minLength={3} maxLength={32} pattern="[a-zA-Z0-9._-]{3,32}" autoComplete="username" disabled={busy || !publicSignupEnabled} required /></label>
            <label>Email<input name="email" type="email" autoComplete="email" disabled={busy || !publicSignupEnabled} required /></label>
            <PasswordInput name="password" label="Password" minLength={10} value={signupPassword} onChange={setSignupPassword} autoComplete="new-password" disabled={busy || !publicSignupEnabled} required />
            <PasswordChecklist checks={passwordChecks(signupPassword)} />
            <small>Self-signup creates a volunteer account only. Staff join via invitation.</small>
            <button className="primary" disabled={busy || !publicSignupEnabled}>
              {busy ? "Creating account..." : "Create volunteer account"} <ArrowRight />
            </button>
          </form>
        )}

        {mode === "invite" && (
          <InviteAuthSection
            inviteToken={inviteToken}
            onTokenChange={(val) => { setInviteToken(val); setInvitePreview(null); }}
            invitePreview={invitePreview}
            invitePassword={invitePassword}
            onPasswordChange={setInvitePassword}
            busy={busy}
            onPreview={handlePreviewInvite}
            onAccept={handleAcceptInvite}
          />
        )}

        {!local && (
          <div className="auth-footer">
            <button type="button" disabled={busy} onClick={handleGuest}>
              {busy ? "Please wait..." : "Try Guest Demo"} <ArrowRight />
            </button>
            <small style={{ textAlign: "center" }}>Volunteer sandbox with seeded Delhi data.</small>
          </div>
        )}
      </div>
    </main>
  );
}
