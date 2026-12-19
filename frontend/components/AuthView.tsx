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
import { Chip, Select, formatDateTime, roleLabel, values } from "./Shared";

type AuthMode = "signin" | "signup" | "invite";

function passwordChecks(pw: string) {
  return {
    length: pw.length >= 10,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
    symbol: /[^A-Za-z0-9\s]/.test(pw),
  };
}

function isStrongPassword(pw: string) {
  const c = passwordChecks(pw);
  return c.length && c.upper && c.lower && c.number && c.symbol;
}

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

  const signupChecks = passwordChecks(signupPassword);
  const inviteChecks = passwordChecks(invitePassword);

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
        setNotice(
          "Account created. Please sign in with your new username and password.",
        );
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
      const info = await previewInvitation(token);
      setInvitePreview(info);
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
        setNotice(
          "Invitation accepted. Please sign in with your new credentials.",
        );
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
      <article className="auth-card">
        <h2 className="brand">
          <Snowflake /> Blanket Run
        </h2>
        <h1>
          {mode === "signin"
            ? local
              ? "Choose demo profile"
              : "Sign in"
            : mode === "signup"
              ? "Create volunteer account"
              : "Accept invitation"}
        </h1>

        <div className="tabs auth-tabs" role="tablist" aria-label="Auth modes">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            className={mode === "signin" ? "tab active" : "tab"}
            disabled={busy}
            onClick={() => switchMode("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            className={mode === "signup" ? "tab active" : "tab"}
            disabled={busy || !publicSignupEnabled}
            title={
              !publicSignupEnabled
                ? "Public volunteer signup is disabled in this environment"
                : undefined
            }
            onClick={() => switchMode("signup")}
          >
            <UserPlus /> Sign up
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "invite"}
            className={mode === "invite" ? "tab active" : "tab"}
            disabled={busy}
            onClick={() => switchMode("invite")}
          >
            <KeyRound /> Invitation
          </button>
        </div>

        {notice && <div className="notice">{notice}</div>}
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}

        {mode === "signin" && (
          <form onSubmit={handleSignIn}>
            {local ? (
              <>
                <Select
                  label="Local demo profile"
                  name="user"
                  value={prefillUser || localUsers[0].id}
                  options={localUsers.map((u) => ({
                    value: u.id,
                    label: u.label,
                  }))}
                />
                <small>
                  Switch across all 5 operational roles plus a suspended account
                  to test role permissions and enforcement.
                </small>
              </>
            ) : (
              <>
                <label>
                  Username
                  <input
                    name="user"
                    defaultValue={prefillUser}
                    autoComplete="username"
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <label>
                  Permanent password (first login only)
                  <input
                    name="newpass"
                    type="password"
                    autoComplete="new-password"
                  />
                </label>
              </>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Signing in..." : "Open workspace"} <ArrowRight />
            </button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignup}>
            {!publicSignupEnabled && (
              <div className="warning">
                Public volunteer signup is disabled in this environment. Use an
                invitation token or choose a local profile.
              </div>
            )}
            <label>
              Username
              <input
                name="user"
                minLength={3}
                maxLength={32}
                pattern="[a-zA-Z0-9._-]{3,32}"
                autoComplete="username"
                disabled={busy || !publicSignupEnabled}
                required
              />
            </label>
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="email"
                disabled={busy || !publicSignupEnabled}
                required
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={10}
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                autoComplete="new-password"
                disabled={busy || !publicSignupEnabled}
                required
              />
            </label>
            <PasswordChecklist checks={signupChecks} />
            <small>
              Self-signup creates a volunteer account in the public workspace.
              Staff and site managers must join via an administrator invitation.
            </small>
            <button
              className="primary"
              disabled={busy || !publicSignupEnabled}
            >
              {busy ? "Creating account..." : "Create volunteer account"}{" "}
              <ArrowRight />
            </button>
          </form>
        )}

        {mode === "invite" && (
          <div className="invite-flow">
            <label>
              Invitation token
              <input
                value={inviteToken}
                onChange={(e) => {
                  setInviteToken(e.target.value);
                  setInvitePreview(null);
                }}
                placeholder="Paste one-time invitation token"
                disabled={busy}
              />
            </label>
            <button
              type="button"
              disabled={busy || !inviteToken.trim()}
              onClick={handlePreviewInvite}
            >
              {busy && !invitePreview ? "Checking..." : "Preview invitation"}
            </button>

            {invitePreview && (
              <div className="invite-summary">
                <div className="between">
                  <b>Invitation details</b>
                  <Chip label={invitePreview.status} />
                </div>
                <div className="meta-grid">
                  <div>
                    <small>Workspace</small>
                    <b>{invitePreview.scope}</b>
                  </div>
                  <div>
                    <small>Role</small>
                    <Chip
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
                    This invitation is awaiting administrator approval before it
                    can be accepted.
                  </div>
                )}
                {invitePreview.status !== "pending" &&
                  invitePreview.status !== "approved" && (
                    <div className="warning">
                      This invitation is {invitePreview.status} and cannot be
                      used.
                    </div>
                  )}

                {invitePreview.status === "approved" && (
                  <form onSubmit={handleAcceptInvite}>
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
                    <label>
                      Password
                      <input
                        name="password"
                        type="password"
                        minLength={10}
                        value={invitePassword}
                        onChange={(e) => setInvitePassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                    </label>
                    <PasswordChecklist checks={inviteChecks} />
                    <button className="primary" disabled={busy}>
                      {busy ? "Activating..." : "Accept and sign in"}{" "}
                      <ArrowRight />
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {!local && (
          <div className="auth-footer">
            <button type="button" disabled={busy} onClick={handleGuest}>
              {busy ? "Please wait..." : "Try Guest Demo"} <ArrowRight />
            </button>
            <small className="centered">
              Live volunteer sandbox with pre-seeded Delhi data.
            </small>
          </div>
        )}
      </article>
    </main>
  );
}

function PasswordChecklist({
  checks,
}: {
  checks: ReturnType<typeof passwordChecks>;
}) {
  return (
    <div className="pw-rules" aria-live="polite">
      <span className={checks.length ? "ok" : ""}>10+ chars</span>
      <span className={checks.upper ? "ok" : ""}>Uppercase</span>
      <span className={checks.lower ? "ok" : ""}>Lowercase</span>
      <span className={checks.number ? "ok" : ""}>Number</span>
      <span className={checks.symbol ? "ok" : ""}>Symbol</span>
    </div>
  );
}
