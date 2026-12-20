import React, { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Building2,
  ChartColumn,
  CloudSnow,
  FlaskConical,
  House,
  LayoutDashboard,
  LogOut,
  Plus,
  Route,
  ScrollText,
  ShieldAlert,
  Snowflake,
  Truck,
  UserCircle2,
  Users,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { active, userSiteIds } from "../packages/shared";
import { local, logout } from "./api";
import { LanguageProvider, useI18n } from "./i18n/context";
import { AuthView } from "./components/AuthView";
import { LandingPage } from "./components/landing/LandingPage";
import { AuditView, SitesView, UsersView } from "./components/AdminViews";
import { DashboardView } from "./components/DashboardView";
import { AnalyticsView, IntakeView, SheltersView } from "./components/OperationsViews";
import { DistributionPlanner } from "./components/DistributionPlanner";
import { LabView, ProfileView, RouteView } from "./components/VolunteerViews";
import { WeatherPage } from "./components/weather/WeatherPage";
import { AppShell, type NavRouteDef } from "./components/ui/AppShell";
import { useAppSession } from "./components/ui/useAppSession";
import { PageHeader } from "./components/Shared";
import "./style.css";

type RouteKey =
  | "overview" | "intake" | "route" | "shelters"
  | "distribution" | "analytics" | "weather" | "sites" | "users"
  | "audit" | "verify" | "profile";

const ROUTES: readonly (NavRouteDef & { key: RouteKey })[] = [
  { key: "overview", path: "/", label: "Overview", hi: "अवलोकन", group: "ops", icon: LayoutDashboard },
  { key: "intake", path: "/intake", label: "Intake", hi: "संग्रह", group: "ops", icon: Boxes },
  { key: "route", path: "/route", label: "My route", hi: "मेरा मार्ग", group: "ops", icon: Route },
  { key: "shelters", path: "/shelter", label: "Shelters", hi: "आश्रय स्थल", group: "ops", icon: House },
  { key: "weather", path: "/weather", label: "Weather", hi: "मौसम", group: "planning", icon: CloudSnow },
  { key: "distribution", path: "/distribution", label: "Distribution", hi: "वितरण", group: "planning", icon: Truck },
  { key: "analytics", path: "/analytics", label: "Analytics", hi: "विश्लेषण", group: "planning", icon: ChartColumn },
  { key: "sites", path: "/sites", label: "Sites", hi: "स्थल", group: "admin", icon: Building2 },
  { key: "users", path: "/users", label: "Users", hi: "उपयोगकर्ता", group: "admin", icon: Users },
  { key: "audit", path: "/audit", label: "Audit log", hi: "ऑडिट रिकॉर्ड", group: "admin", icon: ScrollText },
  { key: "verify", path: "/verify", label: "Verify", hi: "जाँच", group: "admin", icon: FlaskConical },
  { key: "profile", path: "/profile", label: "Profile", hi: "प्रोफ़ाइल", group: "admin", icon: UserCircle2 },
];

const isPublicHomePath = (pathname: string) => pathname === "/home" || pathname === "/welcome";
const isAuthPath = (pathname: string) =>
  pathname === "/login" || pathname === "/signin" || pathname === "/signup";

const resolveRouteKey = (pathname: string): RouteKey => {
  if (pathname === "/needs") return "shelters";
  return ROUTES.find((r) => r.path === pathname)?.key || "overview";
};

function App() {
  const { hi, toggleLang, t, roleName } = useI18n();
  const [pathname, setPathname] = useState(() => location.pathname);
  const [routeKey, setRouteKey] = useState<RouteKey>(() => resolveRouteKey(location.pathname));
  const [showAuth, setShowAuth] = useState(
    () => isAuthPath(location.pathname) || new URLSearchParams(location.search).has("invite"),
  );
  const session = useAppSession(t);
  const { setMessage } = session;

  const go = useCallback((key: string) => {
    const def = ROUTES.find((r) => r.key === key) || ROUTES[0];
    if (location.pathname !== def.path) history.pushState({}, "", def.path);
    setPathname(def.path);
    setRouteKey(def.key);
    setMessage((prev) => (prev && !/error|fail|denied|offline|pending/i.test(prev) ? "" : prev));
    window.scrollTo(0, 0);
  }, [setMessage]);

  const openAuth = useCallback(() => {
    if (local && isPublicHomePath(location.pathname)) {
      history.pushState({}, "", "/");
      setPathname("/");
      setRouteKey("overview");
      setShowAuth(false);
      session.setAuth(true);
      window.scrollTo(0, 0);
      return;
    }
    if (!isAuthPath(location.pathname)) history.pushState({}, "", "/login");
    setPathname("/login");
    setShowAuth(true);
    window.scrollTo(0, 0);
  }, [session]);

  const openPublicHome = useCallback(() => {
    const nextPath = local ? "/home" : "/";
    if (location.pathname !== nextPath) history.pushState({}, "", nextPath);
    setPathname(nextPath);
    setShowAuth(false);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPathname(location.pathname);
      setRouteKey(resolveRouteKey(location.pathname));
      setShowAuth(isAuthPath(location.pathname) || new URLSearchParams(location.search).has("invite"));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (isPublicHomePath(pathname)) {
    return <LandingPage onOpenAuth={openAuth} />;
  }

  if (!session.auth) {
    if (!showAuth) {
      return <LandingPage onOpenAuth={openAuth} />;
    }
    return (
      <AuthView
        onBackToHome={openPublicHome}
        onAuthenticated={() => {
          session.setAuthError("");
          session.setAccessBanner("");
          setShowAuth(false);
          setPathname(location.pathname);
          setRouteKey(resolveRouteKey(location.pathname));
          session.setAuth(true);
        }}
      />
    );
  }

  if (!session.board && session.authError) {
    return (
      <main className="login">
        <article className="access-panel">
          <ShieldAlert className="access-icon" />
          <h1>{t("Access restricted", "पहुँच प्रतिबंधित")}</h1>
          <p>{session.authError}</p>
          <small>{t("If your account was suspended or revoked, contact your organization administrator.", "यदि आपका खाता निलंबित या निरस्त किया गया है, तो अपने संगठन प्रशासक से संपर्क करें।")}</small>
          <button type="button" className="primary mt-12" onClick={logout}>
            <LogOut /> {local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}
          </button>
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

  const { state: s, person: p } = session.board;
  const isAdmin = p.role === "admin";
  const isPrivileged = isAdmin || p.role === "coordinator";
  const isRunner = isPrivileged || p.role === "volunteer";
  const isManager = isPrivileged || p.role === "point_manager";
  const isStaff = isPrivileged || p.role === "shelter_staff";
  const mineCount = s.claims.filter((c) => active(c) && c.user === p.id).length;

  const allowed: Record<RouteKey, boolean> = {
    overview: true, intake: isManager, route: isRunner, shelters: isStaff,
    distribution: isPrivileged, analytics: isPrivileged, weather: isManager || isStaff, sites: isPrivileged,
    users: isPrivileged, audit: isAdmin, verify: local && isAdmin, profile: true,
  };

  const pageTitles: Record<RouteKey, string> = {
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
    <AppShell
      routes={ROUTES} allowed={allowed} routeKey={routeKey} onNavigate={go}
      person={p} assignedSiteCount={userSiteIds(p).length} activeRunCount={mineCount}
      hi={hi} onToggleHi={toggleLang} online={session.online} lowTempC={s.low}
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
          {routeKey === "verify" && <LabView />}
          {routeKey === "profile" && <ProfileView s={s} person={p} busy={session.busy} submit={session.submit} />}
        </fieldset>
      )}

      {session.message && (
        <button type="button" className="toast" onClick={() => session.setMessage("")} aria-label={t("Dismiss notification", "सूचना बंद करें")}>
          <span>{session.message}</span>
          <span className="toast-close">x</span>
        </button>
      )}
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>,
);
