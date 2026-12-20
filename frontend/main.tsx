import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Boxes, Building2, ChartColumn, CloudSnow, Compass, FlaskConical, House, LayoutDashboard, LogOut, Plus, Route, ScrollText, ShieldAlert, Snowflake, Truck, UserCircle2, Users } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { active, userSiteIds } from "../packages/shared";
import { local, logout } from "./api";
import { LanguageProvider, useI18n } from "./i18n/context";
import { APP_PATHS, AUTH_PATHS, resolveRoute, sanitizeNextPath, type AppRouteKey, type AuthMode } from "./routes";
import { AuthView } from "./components/AuthView";
import { LandingPage } from "./components/landing/LandingPage";
import { AuditView, SitesView, UsersView } from "./components/AdminViews";
import { DashboardView } from "./components/DashboardView";
import { AnalyticsView, IntakeView, SheltersView } from "./components/OperationsViews";
import { DistributionPlanner } from "./components/DistributionPlanner";
import { ProfileView, RouteView } from "./components/VolunteerViews";
const LabView = lazy(() =>
  import("./components/LabView").then((m) => ({ default: m.LabView })),
);
import { WeatherPage } from "./components/weather/WeatherPage";
import { WeatherProvider } from "./components/weather/weatherContext";
import { AppErrorBoundary } from "./components/ui/AppErrorBoundary";
import { AppShell, type NavRouteDef } from "./components/ui/AppShell";
import { useAppSession } from "./components/ui/useAppSession";
import { PageHeader } from "./components/Shared";
import "./style.css";

const ROUTES: readonly (NavRouteDef & { key: AppRouteKey })[] = [
  { key: "overview", path: APP_PATHS.overview, label: "Overview", hi: "अवलोकन", group: "ops", icon: LayoutDashboard },
  { key: "intake", path: APP_PATHS.intake, label: "Intake", hi: "संग्रह", group: "ops", icon: Boxes },
  { key: "route", path: APP_PATHS.route, label: "My route", hi: "मेरा मार्ग", group: "ops", icon: Route },
  { key: "shelters", path: APP_PATHS.shelters, label: "Shelters", hi: "आश्रय स्थल", group: "ops", icon: House },
  { key: "weather", path: APP_PATHS.weather, label: "Weather", hi: "मौसम", group: "planning", icon: CloudSnow },
  { key: "distribution", path: APP_PATHS.distribution, label: "Distribution", hi: "वितरण", group: "planning", icon: Truck },
  { key: "analytics", path: APP_PATHS.analytics, label: "Analytics", hi: "विश्लेषण", group: "planning", icon: ChartColumn },
  { key: "sites", path: APP_PATHS.sites, label: "Sites", hi: "स्थल", group: "admin", icon: Building2 },
  { key: "users", path: APP_PATHS.users, label: "Users", hi: "उपयोगकर्ता", group: "admin", icon: Users },
  { key: "audit", path: APP_PATHS.audit, label: "Audit log", hi: "ऑडिट रिकॉर्ड", group: "admin", icon: ScrollText },
  { key: "verify", path: APP_PATHS.verify, label: "Verify", hi: "जाँच", group: "admin", icon: FlaskConical },
  { key: "profile", path: APP_PATHS.profile, label: "Profile", hi: "प्रोफ़ाइल", group: "admin", icon: UserCircle2 },
];

function App() {
  const { hi, toggleLang, t, roleName } = useI18n();
  const [loc, setLoc] = useState(() => ({
    pathname: location.pathname,
    search: location.search,
  }));
  const session = useAppSession(t);
  const { setMessage } = session;

  const pushPath = useCallback((path: string, replace = false) => {
    if (replace) history.replaceState({}, "", path);
    else if (location.pathname + location.search !== path) history.pushState({}, "", path);
    setLoc({ pathname: location.pathname, search: location.search });
    window.scrollTo(0, 0);
  }, []);

  const route = resolveRoute(loc.pathname, loc.search);

  // Normalize legacy aliases (/home -> /, /route -> /app/route, /?invite= -> /invite?invite=)
  useEffect(() => {
    if ("redirect" in route && route.redirect) {
      pushPath(route.redirect, true);
    }
  }, [route, pushPath]);

  useEffect(() => {
    const onPop = () => setLoc({ pathname: location.pathname, search: location.search });
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Redirect unauthenticated visitors requesting /app/* cleanly to /login?next=...
  useEffect(() => {
    if (route.kind === "app" && session.authStatus === "unauthenticated" && !local) {
      const next = sanitizeNextPath(loc.pathname + loc.search);
      pushPath(`/login?next=${encodeURIComponent(next)}`, true);
    }
  }, [route.kind, session.authStatus, loc.pathname, loc.search, pushPath]);

  const go = useCallback((key: string) => {
    const def = ROUTES.find((r) => r.key === key) || ROUTES[0];
    pushPath(def.path);
    setMessage((prev) => (prev && !/error|fail|denied|offline|pending/i.test(prev) ? "" : prev));
  }, [pushPath, setMessage]);

  const handleModeChange = useCallback((mode: AuthMode) => {
    const target = AUTH_PATHS[mode];
    const search = mode === "invite" ? loc.search : "";
    pushPath(`${target}${search}`, true);
  }, [loc.search, pushPath]);

  const handleAuthenticated = useCallback(() => {
    session.setAuthError(null);
    session.setAccessBanner("");
    const next = sanitizeNextPath(new URLSearchParams(location.search).get("next"));
    pushPath(next, true);
    session.setAuth(true);
  }, [pushPath, session]);

  // 1. Public Homepage — always canonical "/"
  if (route.kind === "landing") {
    return (
      <LandingPage
        onOpenAuth={() => {
          if (session.auth && !local) pushPath(APP_PATHS.overview);
          else pushPath(AUTH_PATHS.signin);
        }}
      />
    );
  }

  // 2. Authentication Routes — /login, /signup, /invite
  if (route.kind === "auth") {
    return (
      <AuthView
        key={route.mode}
        initialMode={route.mode}
        onModeChange={handleModeChange}
        onBackToHome={() => pushPath("/")}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  // 3. Honest 404 Not Found for unknown URLs
  if (route.kind === "not_found") {
    return (
      <main className="login">
        <article className="access-panel">
          <Compass className="access-icon" />
          <h1>{t("Page not found", "पृष्ठ नहीं मिला")}</h1>
          <p>{t("We could not find a page at", "इस पते पर कोई पृष्ठ उपलब्ध नहीं है:")} <b>{route.path}</b>.</p>
          <div className="row mt-12">
            <button type="button" className="primary" onClick={() => pushPath("/")}>{t("Go to homepage", "होम पेज पर जाएँ")}</button>
            <button type="button" onClick={() => pushPath(session.auth ? APP_PATHS.overview : AUTH_PATHS.signin)}>
              {session.auth ? t("Open workspace", "कार्यस्थल खोलें") : t("Login", "लॉग इन")}
            </button>
          </div>
        </article>
      </main>
    );
  }

  // 4. Authenticated Workspace Routes (/app and /app/*)
  if (session.authStatus === "checking" && !local) {
    return (
      <main className="login">
        <article className="access-panel" role="status" aria-live="polite" aria-busy="true">
          <Snowflake className="access-icon" />
          <h2>{t("Checking session...", "सत्र की जाँच हो रही है...")}</h2>
          <p>{t("Please wait while we restore your workspace.", "कृपया प्रतीक्षा करें, आपका कार्यक्षेत्र पुनर्स्थापित हो रहा है।")}</p>
        </article>
      </main>
    );
  }

  if (session.authStatus === "error" || (!session.board && session.authError)) {
    const restricted = /restrict|suspend|revok|denied|forbid|प्रतिबंधित|निलंबित/i.test(session.authError || "");
    return (
      <main className="login">
        <article className="access-panel" role="alert">
          <ShieldAlert className="access-icon" />
          <h1>{restricted ? t("Access restricted", "पहुँच प्रतिबंधित") : t("Unable to verify session", "सत्र सत्यापित नहीं हो सका")}</h1>
          <p>{session.authError || t("Check your connection and try again.", "अपना कनेक्शन जाँचें और पुनः प्रयास करें।")}</p>
          {restricted && (
            <small>{t("If your account was suspended or revoked, contact your organization administrator.", "यदि आपका खाता निलंबित या निरस्त किया गया है, तो अपने संगठन प्रशासक से संपर्क करें।")}</small>
          )}
          <div className="row mt-12">
            {!restricted && <button type="button" className="primary" onClick={session.retryAuth}>{t("Retry", "पुनः प्रयास करें")}</button>}
            <button type="button" className={restricted ? "primary" : ""} onClick={logout}>
              <LogOut /> {local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}
            </button>
          </div>
        </article>
      </main>
    );
  }

  if (!session.auth) {
    return (
      <main className="login">
        <article className="access-panel">
          <Snowflake className="access-icon" />
          <h2>{t("Redirecting to sign in...", "लॉग इन पृष्ठ पर जा रहे हैं...")}</h2>
        </article>
      </main>
    );
  }

  if (!session.board) {
    return (
      <main className="login">
        <article className="access-panel">
          <Snowflake className="access-icon" />
          <h2>{t("Connecting to Blanket Run...", "ब्लैंकेट रन से जुड़ रहे हैं...")}</h2>
          {session.message && <div className="warning">{session.message}</div>}
          <button type="button" className="mt-12" onClick={logout}>
            <LogOut /> {local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}
          </button>
        </article>
      </main>
    );
  }

  const routeKey = route.key;
  const { state: s, person: p } = session.board;
  const isAdmin = p.role === "admin";
  const isPrivileged = isAdmin || p.role === "coordinator";
  const isRunner = isPrivileged || p.role === "volunteer";
  const isManager = isPrivileged || p.role === "point_manager";
  const isStaff = isPrivileged || p.role === "shelter_staff";
  const mineCount = (s.claims ?? []).filter((c) => active(c) && c.user === p.id).length;

  const allowed: Record<AppRouteKey, boolean> = {
    overview: true, intake: isManager, route: isRunner, shelters: isStaff,
    distribution: isPrivileged, analytics: isPrivileged, weather: isManager || isStaff, sites: isPrivileged,
    users: isPrivileged, audit: isAdmin, verify: local && isAdmin, profile: true,
  };

  const pageTitles: Record<AppRouteKey, string> = {
    overview: t("Operations overview", "कार्य अवलोकन"),
    intake: t("Donation intake", "योगदान संग्रह"),
    route: t("My route", "मेरा मार्ग"),
    shelters: t("Shelter needs", "आश्रय स्थल अनुरोध"),
    distribution: t("Distribution planner", "वितरण योजना"),
    analytics: t("Relief coverage", "राहत कवरेज"),
    weather: t("Weather intelligence", "मौसम जानकारी"),
    sites: t("Site management", "स्थल प्रबंधन"),
    users: t("Users & invitations", "उपयोगकर्ता व निमंत्रण"),
    audit: t("Inventory audit", "भंडार ऑडिट"),
    verify: t("Verification lab", "सत्यापन प्रयोगशाला"),
    profile: t("My profile", "मेरी प्रोफ़ाइल"),
  };

  const currentRoute = ROUTES.find((r) => r.key === routeKey) || ROUTES[0];
  const isRouteAllowed = allowed[routeKey];

  return (
    <WeatherProvider enabled={isManager || isStaff} boardVersion={s.version}>
    <AppShell
      routes={ROUTES} allowed={allowed} routeKey={routeKey} onNavigate={go}
      person={p} assignedSiteCount={userSiteIds(p).length} activeRunCount={mineCount}
      hi={hi} onToggleHi={toggleLang} online={session.online}
    >
      <PageHeader
        title={isRouteAllowed ? pageTitles[routeKey] : t("Access restricted", "पहुँच प्रतिबंधित")}
        actions={
          isRouteAllowed && routeKey === "overview" ? (
            isManager ? <button type="button" className="primary" onClick={() => go("intake")}><Plus /> {t("Add donation", "योगदान जोड़ें")}</button>
              : isStaff ? <button type="button" className="primary" onClick={() => go("shelters")}><Plus /> {t("Post request", "अनुरोध दर्ज करें")}</button>
                : isRunner ? <button type="button" className="primary" onClick={() => go("route")}><Route /> {t("My route", "मेरा मार्ग")}</button> : null
          ) : null
        }
      />

      {session.accessBanner && (
        <div className="warning" role="alert"><div className="between"><span>{session.accessBanner}</span><button type="button" className="sm" onClick={logout}><LogOut /> {local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}</button></div></div>
      )}

      {session.pinNotice && (
        <div className="pin-banner" role="status">
          <QRCodeSVG value={session.pinNotice.pin} size={76} marginSize={2} />
          <div className="pin-details"><b>{t("Handover PIN", "सुपुर्दगी पिन")}: {session.pinNotice.pin}</b><small>{session.pinNotice.label}</small></div>
          <button type="button" className="ghost sm" onClick={() => session.setPinNotice(null)}>{t("Dismiss", "बंद करें")}</button>
        </div>
      )}

      {!!session.pending.length && (
        <div className="warning">
          <b>{t("Queued offline", "ऑफ़लाइन कतार में")} - {session.pending.length} {t("pending", "लंबित")}</b>
          {session.conflict && (
            <>
              <p className="mt-4">{session.conflict} ({session.pending[0].body.op} v{session.pending[0].body.version}, v{s.version})</p>
              <div className="row mt-8">
                <button type="button" className="sm" onClick={() => session.refresh(true)}>{t("Retry", "पुनः प्रयास करें")}</button>
                <button type="button" className="sm danger" onClick={session.discardFirstPending}>{t("Discard first and review", "पहला हटाएँ और समीक्षा करें")}</button>
              </div>
            </>
          )}
        </div>
      )}

      {!isRouteAllowed ? (
        <article className="access-panel">
          <ShieldAlert className="access-icon" />
          <h2>{t("Permission required", "अनुमति आवश्यक")}</h2>
          <p>{t(`Your role (${roleName(p.role)}) does not have access to`, `आपकी भूमिका (${roleName(p.role)}) को इस पृष्ठ तक पहुँच नहीं है:`)} <b>{currentRoute.path}</b>.</p>
          <div className="row mt-12">
            <button type="button" className="primary" onClick={() => go("overview")}>{t("Back to overview", "अवलोकन पर लौटें")}</button>
            <button type="button" onClick={() => go("profile")}>{t("Open profile", "प्रोफ़ाइल खोलें")}</button>
          </div>
        </article>
      ) : (
        <AppErrorBoundary key={routeKey} compact onReset={() => go("overview")}>
          <fieldset disabled={session.busy}>
            {routeKey === "overview" && <DashboardView s={s} person={p} user={p.id} isRunner={isRunner} isStaff={isStaff} busy={session.busy} submit={session.submit} onNavigate={go} t={t} />}
            {routeKey === "intake" && <IntakeView s={s} person={p} busy={session.busy} submit={session.submit} t={t} />}
            {routeKey === "route" && <RouteView s={s} person={p} busy={session.busy} submit={session.submit} t={t} />}
            {routeKey === "shelters" && <SheltersView s={s} person={p} busy={session.busy} submit={session.submit} t={t} />}
            {routeKey === "distribution" && <DistributionPlanner s={s} />}
            {routeKey === "analytics" && <AnalyticsView s={s} />}
            {routeKey === "weather" && <WeatherPage person={p} />}
            {routeKey === "sites" && <SitesView s={s} person={p} busy={session.busy} submit={session.submit} />}
            {routeKey === "users" && <UsersView s={s} person={p} busy={session.busy} submit={session.submit} inviteNotice={session.inviteNotice} onClearInviteNotice={() => session.setInviteNotice(null)} />}
            {routeKey === "audit" && <AuditView s={s} />}
            {routeKey === "verify" && (
              <Suspense fallback={<article><p>{t("Loading verification lab...", "सत्यापन प्रयोगशाला लोड हो रही है...")}</p></article>}>
                <LabView />
              </Suspense>
            )}
            {routeKey === "profile" && <ProfileView s={s} person={p} busy={session.busy} submit={session.submit} />}
          </fieldset>
        </AppErrorBoundary>
      )}

      {session.message && (
        <button type="button" className="toast" onClick={() => session.setMessage("")} aria-label={t("Dismiss notification", "सूचना बंद करें")}>
          <span>{session.message}</span>
          <span className="toast-close">x</span>
        </button>
      )}
    </AppShell>
    </WeatherProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </AppErrorBoundary>,
);
