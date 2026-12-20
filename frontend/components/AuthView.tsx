import React, { useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, KeyRound, Languages, Snowflake, UserPlus } from "lucide-react";
import {
  acceptInvitationApi,
  demoLogin,
  guestLogin,
  local,
  localUsers,
  login,
  previewInvitation,
  publicSignupEnabled,
  signup,
  type InvitationPreview,
} from "../api";
import type { Role } from "../../packages/shared";
import { useI18n } from "../i18n/context";
import {
  PasswordChecklist,
  PasswordInput,
  Select,
  isStrongPassword,
  passwordChecks,
  values,
} from "./Shared";
import { InviteAuthSection } from "./InviteAuthSection";
import { JudgeDemoSection } from "./JudgeDemoSection";
import { ThemeToggleButton } from "./ui/ThemeToggle";
import { useTheme } from "./ui/useTheme";

type AuthMode = "signin" | "signup" | "invite";

export function AuthView({
  onAuthenticated,
  initialNotice = "",
  initialMode,
  onModeChange,
  onBackToHome,
}: {
  onAuthenticated: () => void;
  initialNotice?: string;
  initialMode?: AuthMode;
  onModeChange?: (mode: AuthMode) => void;
  onBackToHome?: () => void;
}) {
  const { t, hi, toggleLang } = useI18n();
  const initialInvite = useMemo(() => {
    try {
      return new URLSearchParams(location.search).get("invite") || "";
    } catch {
      return "";
    }
  }, []);

  const [mode, setMode] = useState<AuthMode>(
    initialMode ?? (initialInvite ? "invite" : "signin"),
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
  const previewReqIdRef = useRef(0);
  const { theme, toggleTheme } = useTheme();

  function switchMode(next: AuthMode) {
    if (busy) return;
    setError("");
    setNotice("");
    setMode(next);
    onModeChange?.(next);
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
        onAuthenticated();
      }
    } catch (err: any) {
      setError(err.message || t("Could not sign in", "साइन इन नहीं हो सका"));
    } finally {
      setBusy(false);
    }
  }

  const pwPolicyError = () =>
    t(
      "Password must be at least 10 characters with uppercase, lowercase, number, and symbol.",
      "पासवर्ड कम से कम 10 अक्षरों का होना चाहिए जिसमें बड़ा अक्षर, छोटा अक्षर, अंक और चिह्न शामिल हों।",
    );

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !publicSignupEnabled) return;
    const f = values(e.currentTarget);
    const uname = String(f.user || "").trim();
    const email = String(f.email || "").trim();
    const pw = String(f.password || "");
    if (!isStrongPassword(pw)) { setError(pwPolicyError()); return; }
    setBusy(true); setError(""); setNotice("");
    let created = false;
    try {
      await signup({ username: uname, email, password: pw });
      created = true;
      await login(uname, pw, "");
      onAuthenticated();
    } catch (err: any) {
      if (created) {
        setPrefillUser(uname); setSignupPassword(""); setMode("signin"); onModeChange?.("signin");
        setNotice(t("Account created. Sign in with your new username and password.", "खाता बन गया है। अपने नए उपयोगकर्ता नाम और पासवर्ड से साइन इन करें।"));
      } else {
        setError(err.message || t("Could not create account", "खाता नहीं बन सका"));
      }
    } finally { setBusy(false); }
  }

  async function handlePreviewInvite() {
    if (busy) return;
    const token = inviteToken.trim();
    if (!token) { setError(t("Paste your invitation token first.", "पहले अपना आमंत्रण टोकन पेस्ट करें।")); return; }
    const reqId = ++previewReqIdRef.current;
    setBusy(true); setError(""); setNotice(""); setInvitePreview(null);
    try {
      const preview = await previewInvitation(token);
      if (reqId !== previewReqIdRef.current) return;
      setInvitePreview(preview);
    } catch (err: any) {
      if (reqId !== previewReqIdRef.current) return;
      setError(err.message || t("Could not preview invitation", "आमंत्रण देखा नहीं जा सका"));
    } finally {
      if (reqId === previewReqIdRef.current) setBusy(false);
    }
  }

  async function handleAcceptInvite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !invitePreview || invitePreview.status !== "approved") return;
    const f = values(e.currentTarget);
    const uname = String(f.user || "").trim();
    const displayName = String(f.displayName || "").trim();
    const pw = String(f.password || "");
    if (!isStrongPassword(pw)) { setError(pwPolicyError()); return; }
    setBusy(true); setError(""); setNotice("");
    let accepted = false;
    try {
      await acceptInvitationApi({ token: inviteToken.trim(), username: uname, password: pw, displayName: displayName || undefined });
      accepted = true;
      await login(uname, pw, "");
      if (!local) { onAuthenticated(); }
    } catch (err: any) {
      if (accepted) {
        setPrefillUser(uname); setInvitePassword(""); setMode("signin"); onModeChange?.("signin");
        setNotice(t("Invitation accepted. Sign in with your new credentials.", "आमंत्रण स्वीकार कर लिया गया। अपने नए विवरण से साइन इन करें।"));
      } else {
        setError(err.message || t("Could not accept invitation", "आमंत्रण स्वीकार नहीं हो सका"));
      }
    } finally { setBusy(false); }
  }

  async function handleGuest() {
    if (busy || local) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await guestLogin();
      onAuthenticated();
    } catch (err: any) {
      setError(err.message || t("Guest demo unavailable", "अतिथि डेमो उपलब्ध नहीं है"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoRole(role: Role) {
    if (busy || local) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await demoLogin(role);
      onAuthenticated();
    } catch (err: any) {
      setError(err.message || t("Judge demo unavailable", "जज डेमो उपलब्ध नहीं है"));
    } finally {
      setBusy(false);
    }
  }

  const guestDemoEnabled = !local && import.meta.env.VITE_GUEST_DEMO_ENABLED === "true";

  const signupDisabledTitle = !publicSignupEnabled
    ? t(
        "Public volunteer signup is disabled in this environment",
        "इस वातावरण में सार्वजनिक स्वयंसेवक पंजीकरण बंद है",
      )
    : undefined;

  return (
    <main className="login">
      <div className="auth-card">
        <div className="between">
          <div className="brand-mark" style={{ color: "var(--text)" }}>
            <span className="brand-icon" aria-hidden="true">
              <Snowflake />
            </span>
            <span className="brand-copy">
              <span>{t("Blanket Run", "ब्लैंकेट रन")}</span>
              <small style={{ color: "var(--text-secondary)" }}>
                {t("Winter Relief Dispatch", "शीतकालीन राहत समन्वय")}
              </small>
            </span>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              type="button"
              className="ghost sm"
              aria-label={hi ? "Switch to English" : "हिन्दी में बदलें"}
              title={hi ? "Switch to English" : "हिन्दी में बदलें"}
              onClick={toggleLang}
            >
              <Languages /> {hi ? "EN" : "हिन्दी"}
            </button>
            <ThemeToggleButton theme={theme} onToggle={toggleTheme} compact />
          </div>
        </div>

        {onBackToHome && (
          <button
            type="button"
            className="ghost sm"
            style={{ alignSelf: "flex-start" }}
            onClick={onBackToHome}
          >
            <ArrowLeft /> {t("Back to home", "होम पर वापस जाएं")}
          </button>
        )}

        <div>
          <h1>
            {mode === "signin"
              ? local
                ? t("Choose demo profile", "डेमो प्रोफ़ाइल चुनें")
                : t("Sign in", "साइन इन")
              : mode === "signup"
                ? t("Create volunteer account", "स्वयंसेवक खाता बनाएं")
                : t("Accept invitation", "आमंत्रण स्वीकार करें")}
          </h1>
          <small className="mt-4">
            {t(
              "Role-scoped access for shelters, collection centres, and volunteers.",
              "आश्रय स्थलों, संग्रह केंद्रों और स्वयंसेवकों के लिए भूमिका-आधारित पहुँच।",
            )}
          </small>
        </div>

        <div className="tabs auth-tabs" role="tablist" aria-label={t("Authentication modes", "प्रमाणीकरण विकल्प")}>
          <button type="button" role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "tab active" : "tab"} disabled={busy} onClick={() => switchMode("signin")}>{t("Sign in", "साइन इन")}</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "tab active" : "tab"} disabled={busy || !publicSignupEnabled} title={signupDisabledTitle} onClick={() => switchMode("signup")}><UserPlus /> {t("Sign up", "पंजीकरण")}</button>
          <button type="button" role="tab" aria-selected={mode === "invite"} className={mode === "invite" ? "tab active" : "tab"} disabled={busy} onClick={() => switchMode("invite")}><KeyRound /> {t("Invite", "आमंत्रण")}</button>
        </div>

        {notice && <div className="notice">{notice}</div>}
        {error && <div className="warning" role="alert">{error}</div>}

        {mode === "signin" && (
          <form onSubmit={handleSignIn}>
            {local ? (
              <>
                <Select label={t("Local demo profile", "स्थानीय डेमो प्रोफ़ाइल")} name="user" value={prefillUser || localUsers[0].id} options={localUsers.map((u) => ({ value: u.id, label: u.label }))} />
                <small>{t("Test all 5 operational roles plus a suspended account locally.", "स्थानीय रूप से सभी 5 संचालन भूमिकाओं और एक निलंबित खाते की जाँच करें।")}</small>
              </>
            ) : (
              <>
                <label>{t("Username", "उपयोगकर्ता नाम")}<input name="user" defaultValue={prefillUser} autoComplete="username" required /></label>
                <PasswordInput name="password" label={t("Password", "पासवर्ड")} autoComplete="current-password" required />
                <PasswordInput name="newpass" label={t("Permanent password (first login only)", "स्थायी पासवर्ड (केवल पहली बार लॉगिन)")} autoComplete="new-password" />
              </>
            )}
            <button className="primary" disabled={busy}>{busy ? t("Signing in...", "साइन इन हो रहा है...") : t("Open workspace", "कार्यक्षेत्र खोलें")} <ArrowRight /></button>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignup}>
            {!publicSignupEnabled && (
              <div className="warning">{t("Public volunteer signup is disabled in this environment. Use an invitation token or choose a local profile.", "इस वातावरण में सार्वजनिक स्वयंसेवक पंजीकरण बंद है। आमंत्रण टोकन का उपयोग करें या स्थानीय प्रोफ़ाइल चुनें।")}</div>
            )}
            <label>{t("Username", "उपयोगकर्ता नाम")}<input name="user" minLength={3} maxLength={32} pattern="[a-zA-Z0-9._-]{3,32}" autoComplete="username" disabled={busy || !publicSignupEnabled} required /></label>
            <label>{t("Email", "ईमेल")}<input name="email" type="email" autoComplete="email" disabled={busy || !publicSignupEnabled} required /></label>
            <PasswordInput name="password" label={t("Password", "पासवर्ड")} minLength={10} value={signupPassword} onChange={setSignupPassword} autoComplete="new-password" disabled={busy || !publicSignupEnabled} required />
            <PasswordChecklist checks={passwordChecks(signupPassword)} />
            <small>{t("Self-signup creates a volunteer account only. Staff join via invitation.", "स्व-पंजीकरण से केवल स्वयंसेवक खाता बनता है। स्टाफ आमंत्रण से जुड़ते हैं।")}</small>
            <button className="primary" disabled={busy || !publicSignupEnabled}>
              {busy ? t("Creating account...", "खाता बन रहा है...") : t("Create volunteer account", "स्वयंसेवक खाता बनाएं")} <ArrowRight />
            </button>
          </form>
        )}

        {mode === "invite" && (
          <InviteAuthSection
            inviteToken={inviteToken}
            onTokenChange={(val) => { previewReqIdRef.current += 1; setInviteToken(val); setInvitePreview(null); }}
            invitePreview={invitePreview}
            invitePassword={invitePassword}
            onPasswordChange={setInvitePassword}
            busy={busy}
            onPreview={handlePreviewInvite}
            onAccept={handleAcceptInvite}
          />
        )}

        {guestDemoEnabled && (
          <div className="auth-footer">
            <button type="button" disabled={busy} onClick={handleGuest}>
              {busy ? t("Please wait...", "कृपया प्रतीक्षा करें...") : t("Try Guest Demo", "अतिथि डेमो आज़माएं")} <ArrowRight />
            </button>
            <small style={{ textAlign: "center" }}>{t("Volunteer sandbox with seeded Delhi data.", "दिल्ली के नमूना डेटा के साथ स्वयंसेवक डेमो।")}</small>
            <JudgeDemoSection busy={busy} onSelectRole={handleDemoRole} />
          </div>
        )}
      </div>
    </main>
  );
}
