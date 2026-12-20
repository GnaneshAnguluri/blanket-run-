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
import { AuthView } from "./components/AuthView";
import { AuditView, SitesView, UsersView } from "./components/AdminViews";
import { DashboardView } from "./components/DashboardView";
import { AnalyticsView, IntakeView, SheltersView } from "./components/OperationsViews";
import { DistributionPlanner } from "./components/DistributionPlanner";
import { LabView, ProfileView, RouteView } from "./components/VolunteerViews";
import { WeatherPage } from "./components/weather/WeatherPage";
import { AppShell, type NavRouteDef } from "./components/ui/AppShell";
import { useAppSession } from "./components/ui/useAppSession";
import { PageHeader, roleLabel } from "./components/Shared";
import "./style.css";

type RouteKey =
  | "overview" | "intake" | "route" | "shelters"
  | "distribution" | "analytics" | "weather" | "sites" | "users"
  | "audit" | "verify" | "profile";

const ROUTES: readonly (NavRouteDef & { key: RouteKey })[] = [
  { key: "overview", path: "/", label: "Overview", hi: "अवलोकन", group: "ops", icon: LayoutDashboard },
  { key: "intake", path: "/intake", label: "Intake", hi: "संग्रह", group: "ops", icon: Boxes },
  { key: "route", path: "/route", label: "My route", hi: "मेरा मार्ग", group: "ops", icon: Route },
  { key: "shelters", path: "/shelter", label: "Shelters", hi: "आश्रय", group: "ops", icon: House },
  { key: "weather", path: "/weather", label: "Weather", hi: "मौसम", group: "planning", icon: CloudSnow },
  { key: "distribution", path: "/distribution", label: "Distribution", hi: "वितरण", group: "planning", icon: Truck },
  { key: "analytics", path: "/analytics", label: "Analytics", hi: "विश्लेषण", group: "planning", icon: ChartColumn },
  { key: "sites", path: "/sites", label: "Sites", hi: "स्थल", group: "admin", icon: Building2 },
  { key: "users", path: "/users", label: "Users", hi: "उपयोगकर्ता", group: "admin", icon: Users },
  { key: "audit", path: "/audit", label: "Audit log", hi: "रिकॉर्ड", group: "admin", icon: ScrollText },
  { key: "verify", path: "/verify", label: "Verify", hi: "जाँच", group: "admin", icon: FlaskConical },
  { key: "profile", path: "/profile", label: "Profile", hi: "प्रोफ़ाइल", group: "admin", icon: UserCircle2 },
];

const resolveRouteKey = (pathname: string): RouteKey => {
  if (pathname === "/needs") return "shelters";
  return ROUTES.find((r) => r.path === pathname)?.key || "overview";
};

function App() {
  const [hi, setHi] = useState(localStorage.lang === "hi");
  const [routeKey, setRouteKey] = useState<RouteKey>(() => resolveRouteKey(location.pathname));
  const t = useCallback((a: string, b: string) => (hi ? b : a), [hi]);
  const session = useAppSession(t);
  const { setMessage } = session;

  const go = useCallback((key: string) => {
    const def = ROUTES.find((r) => r.key === key) || ROUTES[0];
    if (location.pathname !== def.path) history.pushState({}, "", def.path);
    setRouteKey(def.key);
    setMessage((prev) => (prev && !/error|fail|denied|offline|pending/i.test(prev) ? "" : prev));
    window.scrollTo(0, 0);
  }, [setMessage]);

  useEffect(() => {
    const onPop = () => setRouteKey(resolveRouteKey(location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (!session.auth) {
    return (
      <AuthView
        onAuthenticated={() => {
          session.setAuthError("");
          session.setAccessBanner("");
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
          <h1>Access restricted</h1>
          <p>{session.authError}</p>
          <small>If your account was suspended or revoked, contact your organization administrator.</small>
          <button type="button" className="primary mt-12" onClick={logout}>
            <LogOut /> {local ? "Switch profile" : "Sign out"}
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
          <h2>Connecting to Blanket Run...</h2>
          {session.message && <div className="warning">{session.message}</div>}
          <button type="button" className="mt-12" onClick={logout}>
            <LogOut /> {local ? "Switch profile" : "Sign out"}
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
    intake: "Donation intake",
    route: t("My route", "मेरा मार्ग"),
    shelters: t("Shelter needs", "आश्रय की ज़रूरतें"),
    distribution: t("Distribution planner", "वितरण योजना"),
    analytics: "Relief coverage",
    weather: t("Weather intelligence", "मौसम जानकारी"),
    sites: "Site management",
    users: "Users & invitations",
    audit: "Inventory audit",
    verify: "Verification lab",
    profile: "My profile",
  };

  const currentRoute = ROUTES.find((r) => r.key === routeKey) || ROUTES[0];
  const isRouteAllowed = allowed[routeKey];

  return (
    <AppShell
      routes={ROUTES} allowed={allowed} routeKey={routeKey} onNavigate={go}
      person={p} assignedSiteCount={userSiteIds(p).length} activeRunCount={mineCount}
      hi={hi} onToggleHi={() => { const n = !hi; setHi(n); localStorage.lang = n ? "hi" : "en"; }}
      online={session.online} lowTempC={s.low}
    >
      <PageHeader
        title={isRouteAllowed ? pageTitles[routeKey] : "Access restricted"}
        actions={
          isRouteAllowed && routeKey === "overview" ? (
            isManager ? <button type="button" className="primary" onClick={() => go("intake")}><Plus /> Add donation</button>
              : isStaff ? <button type="button" className="primary" onClick={() => go("shelters")}><Plus /> Post request</button>
                : isRunner ? <button type="button" className="primary" onClick={() => go("route")}><Route /> My route</button> : null
          ) : null
        }
      />

      {session.accessBanner && (
        <div className="warning" role="alert"><div className="between"><span>{session.accessBanner}</span><button type="button" className="sm" onClick={logout}><LogOut /> {local ? "Switch profile" : "Sign out"}</button></div></div>
      )}

      {session.pinNotice && (
        <div className="pin-banner" role="status">
          <QRCodeSVG value={session.pinNotice.pin} size={76} marginSize={2} />
          <div className="pin-details"><b>Handover PIN: {session.pinNotice.pin}</b><small>{session.pinNotice.label}</small></div>
          <button type="button" className="ghost sm" onClick={() => session.setPinNotice(null)}>Dismiss</button>
        </div>
      )}

      {!!session.pending.length && (
        <div className="warning">
          <b>Queued offline - {session.pending.length} pending</b>
          {session.conflict && (
            <>
              <p className="mt-4">{session.conflict} (tried {session.pending[0].body.op} at v{session.pending[0].body.version}, board now v{s.version})</p>
              <div className="row mt-8">
                <button type="button" className="sm" onClick={() => session.refresh(true)}>Retry</button>
                <button type="button" className="sm danger" onClick={session.discardFirstPending}>Discard first and review</button>
              </div>
            </>
          )}
        </div>
      )}

      {!isRouteAllowed ? (
        <article className="access-panel">
          <ShieldAlert className="access-icon" />
          <h2>Permission required</h2>
          <p>Your role ({roleLabel[p.role] || p.role}) does not have access to <b>{currentRoute.path}</b>.</p>
          <div className="row mt-12">
            <button type="button" className="primary" onClick={() => go("overview")}>Back to overview</button>
            <button type="button" onClick={() => go("profile")}>Open profile</button>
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
        <button type="button" className="toast" onClick={() => session.setMessage("")} aria-label="Dismiss notification">
          <span>{session.message}</span>
          <span className="toast-close">x</span>
        </button>
      )}
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
