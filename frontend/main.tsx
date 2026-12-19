import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Building2,
  ChartColumn,
  CheckCircle2,
  ChevronRight,
  CloudSnow,
  FlaskConical,
  House,
  Languages,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  Route,
  ScrollText,
  ShieldAlert,
  Shirt,
  Snowflake,
  Truck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  type State,
  active,
  clean,
  isActiveSite,
  matches,
  site,
  stock,
  sum,
  userSiteIds,
} from "../packages/shared";
import {
  type Action,
  type ActionResponse,
  type Board,
  api,
  enqueue,
  isGuest,
  local,
  login,
  logout,
  queue,
  remove,
  save,
  saved,
  upload,
} from "./api";
import WinterMap from "./Map";
import { AuthView } from "./components/AuthView";
import {
  AuditView,
  type InviteNotice,
  SitesView,
  UsersView,
} from "./components/AdminViews";
import {
  AnalyticsView,
  IntakeView,
  NeedSummaryCard,
  SheltersView,
} from "./components/OperationsViews";
import { LabView, ProfileView, RouteView } from "./components/VolunteerViews";
import { WeatherPage } from "./components/weather/WeatherPage";
import {
  Chip,
  EmptyState,
  PhotoButton,
  roleLabel,
  values,
} from "./components/Shared";
import "./style.css";

type RouteKey =
  | "overview"
  | "intake"
  | "route"
  | "shelters"
  | "analytics"
  | "weather"
  | "sites"
  | "users"
  | "audit"
  | "verify"
  | "profile";

type RouteDef = {
  key: RouteKey;
  path: string;
  label: string;
  hi: string;
  icon: React.ComponentType;
};

const ROUTES: readonly RouteDef[] = [
  {
    key: "overview",
    path: "/",
    label: "Overview",
    hi: "अवलोकन",
    icon: LayoutDashboard,
  },
  {
    key: "intake",
    path: "/intake",
    label: "Intake",
    hi: "संग्रह",
    icon: Boxes,
  },
  {
    key: "route",
    path: "/route",
    label: "My route",
    hi: "मेरा मार्ग",
    icon: Route,
  },
  {
    key: "shelters",
    path: "/shelter",
    label: "Shelters",
    hi: "आश्रय",
    icon: House,
  },
  {
    key: "analytics",
    path: "/analytics",
    label: "Analytics",
    hi: "विश्लेषण",
    icon: ChartColumn,
  },
  {
    key: "weather",
    path: "/weather",
    label: "Weather",
    hi: "मौसम",
    icon: CloudSnow,
  },
  {
    key: "sites",
    path: "/sites",
    label: "Sites",
    hi: "स्थल",
    icon: Building2,
  },
  {
    key: "users",
    path: "/users",
    label: "Users",
    hi: "उपयोगकर्ता",
    icon: Users,
  },
  {
    key: "audit",
    path: "/audit",
    label: "Audit log",
    hi: "रिकॉर्ड",
    icon: ScrollText,
  },
  {
    key: "verify",
    path: "/verify",
    label: "Verify",
    hi: "जाँच",
    icon: FlaskConical,
  },
  {
    key: "profile",
    path: "/profile",
    label: "Profile",
    hi: "प्रोफ़ाइल",
    icon: UserCircle2,
  },
];

function resolveRouteKey(pathname: string): RouteKey {
  if (pathname === "/needs") return "shelters";
  const found = ROUTES.find((r) => r.path === pathname);
  return found ? found.key : "overview";
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function App() {
  const [board, setBoard] = useState<Board>();
  const [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState("");
  const [pinNotice, setPinNotice] = useState<{
    pin: string;
    label: string;
  } | null>(null);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const [routeKey, setRouteKey] = useState<RouteKey>(() =>
    resolveRouteKey(location.pathname),
  );
  const [hi, setHi] = useState(localStorage.lang === "hi");
  const [menu, setMenu] = useState(false);
  const [auth, setAuth] = useState(local && location.pathname !== "/login");
  const [authError, setAuthError] = useState("");
  const [accessBanner, setAccessBanner] = useState("");
  const [pending, setPending] = useState<Awaited<ReturnType<typeof queue>>>([]);
  const [conflict, setConflict] = useState("");
  const [busy, setBusy] = useState(false);

  const draining = useRef(false);
  const pausedConflict = useRef("");
  const boardRef = useRef<Board | undefined>(undefined);
  boardRef.current = board;

  const t = useCallback((a: string, b: string) => (hi ? b : a), [hi]);

  useEffect(() => {
    if (!message) return;
    const isError =
      /error|fail|denied|could not|invalid|wrong|conflict|offline/i.test(
        message,
      );
    const delay = isError ? 9000 : 4000;
    const timer = window.setTimeout(() => setMessage(""), delay);
    return () => clearTimeout(timer);
  }, [message]);

  const go = useCallback((key: RouteKey) => {
    const def = ROUTES.find((r) => r.key === key) || ROUTES[0];
    if (location.pathname !== def.path) {
      history.pushState({}, "", def.path);
    }
    setRouteKey(def.key);
    setMenu(false);
    setMessage((prev) =>
      prev && !/error|fail|denied|offline|pending/i.test(prev) ? "" : prev,
    );
    window.scrollTo(0, 0);
  }, []);

  const refresh = useCallback(async (forceRetry = false) => {
    if (draining.current) return;
    draining.current = true;
    try {
      const list = await queue();
      setPending(list);
      if (!navigator.onLine) {
        setOnline(false);
        return;
      }
      if (forceRetry) {
        pausedConflict.current = "";
        setConflict("");
      }
      if (!pausedConflict.current) {
        for (const entry of list) {
          try {
            await api<ActionResponse>("/api/action", entry.body, entry.key);
            await remove(entry.key);
            pausedConflict.current = "";
            setConflict("");
          } catch (e: any) {
            if (!e.status) throw e;
            if (e.status === 401) {
              setAuth(false);
              return;
            }
            pausedConflict.current = e.message || "Queued action rejected";
            setConflict(pausedConflict.current);
            if (e.status === 403) {
              setAccessBanner(e.message || "Access denied");
            }
            setOnline(true);
            break;
          }
        }
      }
      setPending(await queue());
      const data = await api<Board>("/api/dashboard");
      setOnline(true);
      setAuthError("");
      setAccessBanner("");
      setBoard(data);
      await save(data);
    } catch (e: any) {
      if (!e.status || !navigator.onLine) {
        setOnline(false);
        if (!boardRef.current) setMessage(e.message || "Offline");
      } else {
        setOnline(true);
        if (e.status === 401) {
          setAuth(false);
        } else if (e.status === 403) {
          const msg = e.message || "Account access is restricted or suspended.";
          if (!boardRef.current) {
            setAuthError(msg);
          } else {
            setAccessBanner(msg);
          }
        } else if (!boardRef.current) {
          setMessage(e.message || "Could not load workspace");
        }
      }
    } finally {
      draining.current = false;
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      if (!local && location.pathname !== "/login") {
        login("", "", "")
          .then(() => setAuth(true))
          .catch(() => {});
      }
      return;
    }
    saved().then((x) => x && setBoard((b) => b || x));
    refresh();
    const timer = setInterval(() => {
      refresh(false);
    }, 5000);
    let socket: WebSocket | undefined;
    let reconnect: number | undefined;
    let closed = false;
    const connect = async () => {
      if (!import.meta.env.VITE_WS_URL || local || closed) return;
      const retry = () => {
        if (!closed) reconnect = window.setTimeout(connect, 10000);
      };
      try {
        const { ticket } = await api<{ ticket: string }>("/api/socket");
        if (closed) return;
        socket = new WebSocket(
          import.meta.env.VITE_WS_URL + "?ticket=" + encodeURIComponent(ticket),
        );
        socket.onmessage = () => refresh(false);
        socket.onclose = retry;
      } catch {
        retry();
      }
    };
    connect();
    const onPop = () => setRouteKey(resolveRouteKey(location.pathname));
    const onNet = () => refresh(false);
    window.addEventListener("popstate", onPop);
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      closed = true;
      clearTimeout(reconnect);
      socket?.close();
      clearInterval(timer);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
    };
  }, [auth, refresh]);

  const submit = useCallback(
    async (
      op: string,
      fields: Record<string, unknown> = {},
      form?: HTMLFormElement,
    ) => {
      const currentBoard = boardRef.current;
      if (!currentBoard || busy) return;
      setBusy(true);
      setMessage("");
      const body: Action = { ...fields, op, version: currentBoard.state.version };
      const key = crypto.randomUUID();
      try {
        if (fields.photo instanceof File) {
          delete body.photo;
          if (fields.photo.size > 0) {
            if (!navigator.onLine || !online) {
              throw new Error("Reconnect before uploading a photo.");
            }
            body.photo = await upload(fields.photo, {
              kind: op === "intake" ? "lot" : "delivery",
              site: typeof fields.site === "string" ? fields.site : undefined,
              claim: typeof fields.claim === "string" ? fields.claim : undefined,
            });
          }
        }
        if (!navigator.onLine || !online) {
          if (!["intake", "pickup", "transit", "release"].includes(op)) {
            throw new Error("Reconnect before performing this action.");
          }
          await enqueue({ body, key });
          setPending(await queue());
          setMessage("Queued offline - Sync pending");
        } else {
          const r = await api<ActionResponse>(
            op === "claim" ? "/api/claims" : "/api/action",
            body,
            key,
          );
          if (r.pin) {
            setPinNotice({
              pin: r.pin,
              label:
                op === "rotate"
                  ? "New handover PIN generated. Save now."
                  : "Handover PIN created. Save now. Rotate if lost.",
            });
            setMessage("Changes saved");
          } else if (r.inviteToken) {
            setInviteNotice({
              token: r.inviteToken,
              role: String(fields.role || r.invitation?.role || "volunteer"),
              email: String(fields.email || r.invitation?.email || ""),
              status: String(r.invitation?.status || "approved"),
            });
            setMessage("Invitation created - copy token now");
          } else if (op === "claim") {
            setMessage("Pickup reserved - Open My route to continue");
          } else {
            setMessage(t("Changes saved", "सहेजा गया"));
          }
          await refresh(false);
        }
        form?.reset();
      } catch (e: any) {
        if (e.status === 403) {
          setAccessBanner(e.message || "Permission denied");
        }
        setMessage(e.message || "Could not complete action");
        if (e.status === 409) {
          await refresh(false);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, online, refresh, t],
  );

  const toast = message && (
    <button
      type="button"
      className="toast"
      onClick={() => setMessage("")}
      aria-label="Dismiss notification"
    >
      <span>{message}</span>
      <span className="toast-close">x</span>
    </button>
  );

  if (!auth) {
    return (
      <AuthView
        onAuthenticated={() => {
          setAuthError("");
          setAccessBanner("");
          setRouteKey(resolveRouteKey(location.pathname));
          setAuth(true);
        }}
      />
    );
  }

  if (!board && authError) {
    return (
      <main className="login">
        <article className="access-panel">
          <ShieldAlert className="access-icon" />
          <h1>Access restricted</h1>
          <p>{authError}</p>
          <p>
            If your account was suspended or revoked, contact your organization
            administrator to restore access.
          </p>
          <div className="row mt-16">
            <button type="button" className="primary" onClick={logout}>
              <LogOut /> {local ? "Switch profile" : "Sign out"}
            </button>
          </div>
        </article>
      </main>
    );
  }

  if (!board) {
    return (
      <main className="login">
        <article className="access-panel">
          <Snowflake className="access-icon" />
          <h2>Connecting to Blanket Run...</h2>
          {message && <div className="warning">{message}</div>}
          <button type="button" className="mt-12" onClick={logout}>
            <LogOut /> {local ? "Switch profile" : "Sign out"}
          </button>
        </article>
      </main>
    );
  }

  const { state: s, person: p } = board;
  const user = p.id;
  const isAdmin = p.role === "admin";
  const isPrivileged = isAdmin || p.role === "coordinator";
  const isRunner = isPrivileged || p.role === "volunteer";
  const isManager = isPrivileged || p.role === "point_manager";
  const isStaff = isPrivileged || p.role === "shelter_staff";
  const assignedSites = userSiteIds(p);

  const allowed: Record<RouteKey, boolean> = {
    overview: true,
    intake: isManager,
    route: isRunner,
    shelters: isStaff,
    analytics: isPrivileged,
    weather: isManager || isStaff,
    sites: isPrivileged,
    users: isPrivileged,
    audit: isAdmin,
    verify: local && isAdmin,
    profile: true,
  };

  const currentRoute = ROUTES.find((r) => r.key === routeKey) || ROUTES[0];
  const isRouteAllowed = allowed[routeKey];

  const runs = s.claims.filter(active);
  const mine = runs.filter((c) => c.user === user);
  const moving = runs.filter((c) => c.status !== "Reserved");
  const alerts = runs.filter((c) => c.surplus);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0));
  const held = sum(s.lots, (l) => (l.condition === "Needs wash" ? l.qty : 0));
  const delivered = sum(s.lots, (l) => stock(s, l).delivered);
  const candidates = isRunner ? matches(s, user) : [];
  const candidateLots = Array.from(new Set(candidates.map((x) => x.l)));
  const locationName = (id: string) => site(s, id)?.name || id;

  const pageTitles: Record<RouteKey, string> = {
    overview: t("Operations overview", "कार्य अवलोकन"),
    intake: "Donation intake",
    route: t("My route", "मेरा मार्ग"),
    shelters: t("Shelter needs", "आश्रय की ज़रूरतें"),
    analytics: "Relief coverage",
    weather: t("Weather intelligence", "मौसम जानकारी"),
    sites: "Site management",
    users: "Users & invitations",
    audit: "Inventory audit",
    verify: "Verification lab",
    profile: "My profile",
  };

  const kpis = [
    [Package, "Available", available, "Clean items"],
    [Shirt, "Quarantined", held, "Awaiting wash"],
    [Truck, "In transit", sum(moving, (c) => c.qty), plural(moving.length, "run")],
    [CheckCircle2, "Delivered", delivered, "Verified items"],
  ] as const;

  const matchedPickupsCard = (
    <article>
      <h2>
        Matched pickups <span>{candidateLots.length}</span>
      </h2>
      {!candidateLots.length && (
        <p className="mt-8">
          No whole bundles fit your vehicle and open requests.
        </p>
      )}
      {candidateLots.map((l) => {
        const x = stock(s, l);
        const opts = candidates.filter((m) => m.l.id === l.id);
        return (
          <section key={l.id}>
            <div className="between">
              <b>
                {l.item} x {x.left}
              </b>
              <Chip label={l.condition} />
            </div>
            <p>
              {locationName(l.site)} | {l.size} | Warmth {l.warmth}
            </p>
            <small>
              {l.id} | {x.reserved} reserved | {x.moving} moving |{" "}
              {x.delivered} delivered
            </small>
            <div className="row mt-8">
              <PhotoButton photoKey={l.photo} title={`Lot ${l.id}`} />
            </div>
            {opts.length > 0 && (
              <form
                className="inline"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = values(e.currentTarget);
                  submit(
                    "claim",
                    { lot: l.id, need: String(f.need || "") },
                    e.currentTarget,
                  );
                }}
              >
                <select aria-label="Destination" name="need">
                  {opts.map((m) => (
                    <option value={m.n.id} key={m.n.id}>
                      {locationName(m.n.site)} ({m.km.toFixed(1)} km)
                    </option>
                  ))}
                </select>
                <button className="primary" disabled={busy}>
                  {t("Claim", "आरक्षित करें")}
                </button>
              </form>
            )}
          </section>
        );
      })}
    </article>
  );

  return (
    <>
      {menu && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={menu ? "open" : ""}>
        <div className="drawer-head">
          <h2 className="brand">
            <Snowflake /> Blanket Run
          </h2>
          <button
            type="button"
            className="drawer-close"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
        </div>
        <small>WORKSPACE</small>
        {ROUTES.map((r) => {
          if (!allowed[r.key]) return null;
          const Icon = r.icon;
          return (
            <button
              type="button"
              className={routeKey === r.key ? "active" : ""}
              key={r.key}
              onClick={() => go(r.key)}
            >
              <Icon />
              <span>{hi ? r.hi : r.label}</span>
              {r.key === "route" && !!mine.length && (
                <em className="nav-badge">{mine.length}</em>
              )}
            </button>
          );
        })}
        <footer>
          <button
            type="button"
            onClick={() => {
              const next = !hi;
              setHi(next);
              localStorage.lang = next ? "hi" : "en";
            }}
          >
            <Languages />
            {hi ? "English" : "हिन्दी"}
          </button>
          <button type="button" onClick={logout}>
            <LogOut />
            {local ? "Switch profile" : "Sign out"}
          </button>
          <div className="row user-footer">
            <strong>{(p.displayName || user)[0]?.toUpperCase() || "U"}</strong>
            <div className="user-meta">
              <b>{(p.displayName || user).slice(0, 18)}</b>
              <small>
                {local
                  ? roleLabel[p.role] || p.role
                  : isGuest()
                    ? "Guest sandbox"
                    : roleLabel[p.role] || p.role}
              </small>
              <small>
                {local ? "Local demo" : p.scope}
                {assignedSites.length > 0
                  ? ` | ${assignedSites.length} site${assignedSites.length === 1 ? "" : "s"}`
                  : ""}
              </small>
            </div>
          </div>
        </footer>
      </aside>

      <main>
        <header>
          <button
            type="button"
            className="hamb"
            aria-label="Toggle menu"
            onClick={() => setMenu(!menu)}
          >
            <Menu />
          </button>
          <div className="row header-crumb">
            <MapPin />
            <span>{local ? "South Delhi" : p.scope}</span>
            <ChevronRight />
            <span>{currentRoute.label}</span>
            <Chip label={roleLabel[p.role] || p.role} tone={p.role} />
            {p.status && p.status !== "active" && <Chip label={p.status} />}
          </div>
          <div className="row">
            {s.low != null && (
              <small className="weather-chip">
                <Snowflake /> {s.low}C {online ? "low" : "sample"}
                <a
                  className="wx-chip-link"
                  href="https://open-meteo.com/"
                  target="_blank"
                  rel="noreferrer"
                  title="Weather data by Open-Meteo.com"
                >
                  Open-Meteo
                </a>
              </small>
            )}
            <Chip label={online ? "Live" : "Offline"} />
          </div>
        </header>

        <div className="between intro">
          <h1>{isRouteAllowed ? pageTitles[routeKey] : "Access restricted"}</h1>
          {isRouteAllowed && routeKey === "overview" && isManager && (
            <button
              type="button"
              className="primary"
              onClick={() => go("intake")}
            >
              <Plus /> Add donation
            </button>
          )}
          {isRouteAllowed &&
            routeKey === "overview" &&
            !isManager &&
            isStaff && (
              <button
                type="button"
                className="primary"
                onClick={() => go("shelters")}
              >
                <Plus /> Post request
              </button>
            )}
          {isRouteAllowed &&
            routeKey === "overview" &&
            !isManager &&
            !isStaff &&
            isRunner && (
              <button
                type="button"
                className="primary"
                onClick={() => go("route")}
              >
                <Route /> My route
              </button>
            )}
        </div>

        {accessBanner && (
          <div className="warning" role="alert">
            <div className="between">
              <span>{accessBanner}</span>
              <button type="button" className="sm" onClick={logout}>
                <LogOut /> {local ? "Switch profile" : "Sign out"}
              </button>
            </div>
          </div>
        )}

        {pinNotice && (
          <div className="pin-banner" role="status">
            <QRCodeSVG
              value={pinNotice.pin}
              size={84}
              marginSize={3}
              style={{ width: 84, height: 84, flexShrink: 0 }}
            />
            <div className="pin-details">
              <b>Handover PIN: {pinNotice.pin}</b>
              <p>{pinNotice.label}</p>
            </div>
            <button
              type="button"
              className="ghost sm"
              onClick={() => setPinNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {!!pending.length && (
          <div className="warning">
            <b>Queued offline - {pending.length} pending</b>
            {conflict && (
              <>
                <p>
                  {conflict} (tried {pending[0].body.op} at v
                  {pending[0].body.version}, board now v{s.version})
                </p>
                <div className="row mt-8">
                  <button
                    type="button"
                    className="sm"
                    onClick={() => refresh(true)}
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    className="sm danger"
                    onClick={async () => {
                      await remove(pending[0].key);
                      pausedConflict.current = "";
                      setConflict("");
                      refresh(true);
                    }}
                  >
                    Discard first and review
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {!!alerts.length && routeKey === "overview" && isRouteAllowed && (
          <div className="warning">
            {sum(alerts, (c) => c.surplus)} items need redirection (
            {alerts.map((c) => c.user).join(", ")})
          </div>
        )}

        {!isRouteAllowed ? (
          <article className="access-panel">
            <ShieldAlert className="access-icon" />
            <h2>Permission required</h2>
            <p>
              Your role ({roleLabel[p.role] || p.role}) does not have access to{" "}
              <b>{currentRoute.path}</b>.
            </p>
            <div className="row mt-16">
              <button
                type="button"
                className="primary"
                onClick={() => go("overview")}
              >
                Back to overview
              </button>
              <button type="button" onClick={() => go("profile")}>
                Open profile
              </button>
            </div>
          </article>
        ) : (
          <fieldset disabled={busy}>
            {(routeKey === "overview" || routeKey === "analytics") && (
              <div className="kpis mb-16">
                {kpis.map(([Icon, name, num, desc]) => (
                  <article key={name}>
                    <div className="row">
                      <Icon />
                      {name}
                    </div>
                    <div className="row">
                      <strong>{num}</strong>
                      <small>{desc}</small>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {routeKey === "overview" && (
              <>
                <div className="grid wide">
                  <article className="mapbox">
                    <div className="between">
                      <h2>Dispatch map</h2>
                      <small>&#9670; Hub &nbsp; &#8962; Shelter</small>
                    </div>
                    <WinterMap s={s} />
                  </article>
                  <article className="scroll">
                    <h2>
                      Active runs <span>{runs.length}</span>
                    </h2>
                    {runs.map((c) => {
                      const l = s.lots.find((x) => x.id === c.lot);
                      const n = s.needs.find((x) => x.id === c.need);
                      return (
                        <section key={c.id}>
                          <div className="between">
                            <b>
                              {c.user} | {c.qty} {l?.item || "items"}
                            </b>
                            <Chip label={c.status} />
                          </div>
                          <p>
                            {l ? locationName(l.site) : c.lot} -&gt;{" "}
                            {n ? locationName(n.site) : c.need}
                          </p>
                          {!!c.surplus && (
                            <small className="text-danger">
                              {c.surplus} surplus needs redirection
                            </small>
                          )}
                        </section>
                      );
                    })}
                    {!runs.length && (
                      <EmptyState title="No pickups in progress" />
                    )}
                  </article>
                </div>

                <div className="grid two">
                  <div className="overview-col">
                    <article>
                      <h2>Collection points</h2>
                      {s.sites
                        .filter((x) => x.kind === "point")
                        .map((x) => {
                          const items = s.lots
                            .filter(
                              (l) =>
                                l.site === x.id && clean(l) && stock(s, l).left,
                            )
                            .map((l) => `${stock(s, l).left} ${l.item}`);
                          return (
                            <section key={x.id}>
                              <div className="between">
                                <b>{x.name}</b>
                                {!isActiveSite(x) && (
                                  <Chip label={x.status ?? "inactive"} />
                                )}
                              </div>
                              <p>{items.join(" | ") || "No clean stock"}</p>
                            </section>
                          );
                        })}
                      {!s.sites.some((x) => x.kind === "point") && (
                        <EmptyState title="No collection points in view" />
                      )}
                    </article>

                    {isRunner && matchedPickupsCard}
                  </div>

                  <article>
                    <h2>Shelter needs</h2>
                    {s.needs.length ? (
                      s.needs.map((n) => (
                        <NeedSummaryCard key={n.id} s={s} n={n} />
                      ))
                    ) : (
                      <EmptyState title="No shelter requests in view" />
                    )}
                  </article>
                </div>
              </>
            )}

            {routeKey === "intake" && (
              <IntakeView s={s} person={p} busy={busy} submit={submit} t={t} />
            )}

            {routeKey === "route" && (
              <RouteView s={s} person={p} busy={busy} submit={submit} t={t} />
            )}

            {routeKey === "shelters" && (
              <SheltersView
                s={s}
                person={p}
                busy={busy}
                submit={submit}
                t={t}
              />
            )}

            {routeKey === "analytics" && <AnalyticsView s={s} />}

            {routeKey === "weather" && <WeatherPage person={p} />}

            {routeKey === "sites" && (
              <SitesView s={s} person={p} busy={busy} submit={submit} />
            )}

            {routeKey === "users" && (
              <UsersView
                s={s}
                person={p}
                busy={busy}
                submit={submit}
                inviteNotice={inviteNotice}
                onClearInviteNotice={() => setInviteNotice(null)}
              />
            )}

            {routeKey === "audit" && <AuditView s={s} />}

            {routeKey === "verify" && <LabView />}

            {routeKey === "profile" && (
              <ProfileView s={s} person={p} busy={busy} submit={submit} />
            )}
          </fieldset>
        )}

        {toast}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
