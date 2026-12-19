import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Boxes,
  Route,
  House,
  ChartColumn,
  ScrollText,
  FlaskConical,
  ArrowRight,
  Plus,
  Package,
  Truck,
  CheckCircle2,
  Shirt,
  MapPin,
  Snowflake,
  ShieldCheck,
  Menu,
  ChevronRight,
  LogOut,
  Languages,
  TriangleAlert,
  Printer,
  ArrowUpRight,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  type State,
  type Claim,
  type Need,
  type Lot,
  vehicles,
  mode,
  load,
  stock,
  demand,
  matches,
  conditions,
  weights,
  urgency,
  sizes,
  site,
  active,
  audit,
  clean,
  sum,
} from "../packages/shared";
import {
  api,
  local,
  login,
  signup,
  guestLogin,
  isGuest,
  logout,
  username,
  type Board,
  type Action,
  queue,
  enqueue,
  remove,
  save,
  saved,
  upload,
} from "./api";
import WinterMap from "./Map";
import "./style.css";
const pages = [
  "Overview",
  "Intake",
  "My route",
  "Shelters",
  "Analytics",
  "Audit log",
  "Verify",
];
const hindi = ["अवलोकन", "संग्रह", "मेरा मार्ग", "आश्रय", "विश्लेषण", "रिकॉर्ड", "जाँच"];
const paths = [
  "/",
  "/intake",
  "/route",
  "/shelter",
  "/analytics",
  "/audit",
  "/verify",
];
const icons = [
  LayoutDashboard,
  Boxes,
  Route,
  House,
  ChartColumn,
  ScrollText,
  FlaskConical,
];
const clock = (n: number) =>
  new Date(n).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
const values = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form));
const brand = (
  <h2 className="brand">
    <Snowflake /> Blanket Run
  </h2>
);
function Select({
  name,
  options,
  label,
  value,
}: {
  name: string;
  options: string[];
  label: string;
  value?: string | number;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Lab() {
  const [report, set] = useState(""),
    [busy, working] = useState(false);
  async function run(n: number) {
    working(true);
    try {
      const room = "lab-" + crypto.randomUUID();
      const send = (body?: Record<string, unknown>, who = "Lab") =>
        api(
          body?.op === "claim"
            ? "/api/claims"
            : body
              ? "/api/action"
              : "/api/dashboard",
          body,
          crypto.randomUUID(),
          room,
          who,
        );
      const snapshot = async (): Promise<State> => (await send()).state;
      let s = await snapshot();
      const m = matches(s, "Lab")[0];
      const result = await Promise.all(
        Array.from({ length: n }, async (_, i) => {
          const start = performance.now();
          try {
            await send(
              { op: "claim", lot: m.l.id, need: m.n.id, version: s.version },
              "Runner" + i,
            );
            return "201 · " + Math.round(performance.now() - start) + "ms";
          } catch (e: any) {
            return (
              e.status + " · " + Math.round(performance.now() - start) + "ms"
            );
          }
        }),
      );
      s = await snapshot();
      const c = s.claims.find((x) => x.user.startsWith("Runner"))!;
      const act = async (op: string, data = {}) => {
        await send({ op, claim: c.id, version: s.version, ...data }, c.user);
        s = await snapshot();
      };
      await act("pickup", { qty: c.qty });
      await act("transit");
      await act("edit", { need: c.need, qty: 4, priority: "Critical" });
      const changed = s.claims.find((x) => x.id === c.id)!;
      const target = matches(s, c.user, changed)[0];
      await act("reroute", { need: target.n.id });
      set(
        result.filter((x) => x.startsWith("201")).length +
          " successful · " +
          result.filter((x) => x.startsWith("409")).length +
          " conflicts\n" +
          changed.surplus +
          " units redirected · " +
          audit(s).length +
          " audit errors\n\n" +
          result.join("\n"),
      );
    } catch (e: any) {
      set(e.message);
    } finally {
      working(false);
    }
  }
  return (
    <article>
      <h2>Concurrent claim test</h2>
      <p>
        Race for one isolated bundle, then reduce demand mid-route and split the
        delivery. Choose the number of volunteers.
      </p>
      <div className="row">
        {[2, 5, 10, 20].map((n) => (
          <button key={n} disabled={busy} onClick={() => run(n)}>
            {n} volunteers
          </button>
        ))}
      </div>
      <pre>{busy ? "Running…" : report}</pre>
    </article>
  );
}
function App() {
  const [board, set] = useState<Board>(),
    [online, network] = useState(navigator.onLine),
    [message, notify] = useState(""),
    [page, show] = useState(Math.max(0, paths.indexOf(location.pathname))),
    [hi, lang] = useState(localStorage.lang === "hi"),
    [menu, toggle] = useState(false),
    [auth, ready] = useState(local && location.pathname !== "/login"),
    [registering, setRegistering] = useState(false),
    [filter, search] = useState(""),
    [dialog, modal] = useState(""),
    [pending, push] = useState<Awaited<ReturnType<typeof queue>>>([]),
    [conflict, pause] = useState(""),
    [busy, working] = useState(false),
    [preview, impact] = useState(0);
  const t = (a: string, b: string) => (hi ? b : a);
  const draining = useRef(false);
  function go(i: number) {
    history.pushState({}, "", paths[i]);
    show(i);
    toggle(false);
    modal("");
    window.scrollTo(0, 0);
  }
  async function refresh() {
    if (draining.current) return;
    draining.current = true;
    try {
      const list = await queue();
      push(list);
      if (!navigator.onLine) {
        network(false);
        return;
      }
      for (const entry of list) {
        try {
          await api("/api/action", entry.body, entry.key);
          await remove(entry.key);
          pause("");
        } catch (e: any) {
          if (!e.status) throw e;
          pause(e.message);
          break;
        }
      }
      push(await queue());
      const data = await api();
      network(true);
      set(data);
      await save(data);
    } catch (e: any) {
      network(false);
      if (e.status === 401) ready(false);
      else if (!board) notify(e.message);
    } finally {
      draining.current = false;
    }
  }
  useEffect(() => {
    if (!auth) {
      if (!local && location.pathname !== "/login")
        login("", "", "")
          .then(() => ready(true))
          .catch(() => {});
      return;
    }
    saved().then((x) => x && set((b) => b || x));
    refresh();
    const timer = setInterval(refresh, 5000);
    let socket: WebSocket | undefined,
      reconnect: number | undefined,
      closed = false;
    const connect = async () => {
      if (!import.meta.env.VITE_WS_URL || local || closed) return;
      const retry = () => {
        if (!closed) reconnect = window.setTimeout(connect, 10000);
      };
      try {
        const { ticket } = await api("/api/socket");
        if (closed) return;
        socket = new WebSocket(
          import.meta.env.VITE_WS_URL + "?ticket=" + encodeURIComponent(ticket),
        );
        socket.onmessage = refresh;
        socket.onclose = retry;
      } catch {
        retry();
      }
    };
    connect();
    const pop = () => show(Math.max(0, paths.indexOf(location.pathname)));
    window.addEventListener("popstate", pop);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      closed = true;
      clearTimeout(reconnect);
      socket?.close();
      clearInterval(timer);
      window.removeEventListener("popstate", pop);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, [auth]);
  async function submit(
    op: string,
    fields: Record<string, unknown> = {},
    form?: HTMLFormElement,
  ) {
    if (!board || busy) return;
    working(true);
    notify("");
    const body: Action = { ...fields, op, version: board.state.version };
    const key = crypto.randomUUID();
    try {
      if (fields.photo instanceof File) {
        delete body.photo;
        if (fields.photo.size) body.photo = await upload(fields.photo);
      }
      if (!navigator.onLine || !online) {
        if (!["intake", "pickup", "transit", "release"].includes(op))
          throw Error("Reconnect before performing this action.");
        await enqueue({ body, key });
        push(await queue());
        notify("Queued offline · Sync pending");
      } else {
        const r = await api(
          op === "claim" ? "/api/claims" : "/api/action",
          body,
          key,
        );
        notify(
          r.pin
            ? "Handover PIN · " + r.pin + " — save now. Rotate if lost."
            : op === "claim"
              ? "Pickup reserved · Open My route to continue"
              : t("Changes saved", "सहेजा गया"),
        );
        await refresh();
      }
      form?.reset();
      modal("");
    } catch (e: any) {
      notify(e.message);
      await refresh();
    } finally {
      working(false);
    }
  }
  const toast = message && (
    <button className="toast" onClick={() => notify("")}>
      {message.startsWith("Handover PIN") && (
        <QRCodeSVG
          value={message.split(" · ")[1].slice(0, 4)}
          size={90}
          style={{ width: 90, height: 90 }}
          marginSize={3}
        />
      )}
      {message}　×
    </button>
  );
  if (!auth)
    return (
      <main className="login">
        <article>
          {brand}
          <h1>
            {local
              ? "Choose demo profile"
              : registering
                ? "Create account"
                : "Sign in"}
          </h1>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = values(e.currentTarget);
              try {
                if (!local && registering) {
                  notify("Creating account…");
                  await signup({
                    username: String(f.user || ""),
                    email: String(f.email || ""),
                    password: String(f.password || ""),
                    orgId: String(f.orgId || "demo"),
                    cityCode: String(f.cityCode || "south_delhi"),
                  });
                  await login(String(f.user), String(f.password), "");
                } else {
                  await login(
                    String(f.user),
                    String(f.password),
                    String(f.newpass || ""),
                  );
                }
                history.replaceState({}, "", "/");
                ready(true);
                notify("");
              } catch (e: any) {
                notify(e.message);
              }
            }}
          >
            {local ? (
              <Select
                label="Local workspace"
                name="user"
                options={["Karthik", "Mira", "Dev", "Ria"]}
              />
            ) : registering ? (
              <>
                <label>
                  Username
                  <input name="user" minLength={3} maxLength={32} required />
                </label>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" minLength={8} required />
                </label>
                <div className="pair">
                  <label>
                    Org ID
                    <input name="orgId" defaultValue="demo" required />
                  </label>
                  <label>
                    City code
                    <input name="cityCode" defaultValue="south_delhi" required />
                  </label>
                </div>
                <small>
                  Joining an existing org gives volunteer access. A brand-new
                  org creates a coordinator workspace.
                </small>
              </>
            ) : (
              <>
                <label>
                  Username
                  <input name="user" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" required />
                </label>
                <label>
                  Permanent password on first login
                  <input name="newpass" type="password" />
                </label>
              </>
            )}
            <button className="primary">
              {registering ? "Create account" : "Open workspace"} <ArrowRight />
            </button>
          </form>
          {!local && (
            <div style={{ marginTop: 14, display: "grid", gap: 6 }}>
              <button
                type="button"
                onClick={() => {
                  notify("");
                  setRegistering(!registering);
                }}
              >
                {registering
                  ? "Already have an account? Sign in"
                  : "New here? Create an account"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    notify("Starting guest sandbox…");
                    await guestLogin();
                    history.replaceState({}, "", "/");
                    ready(true);
                    notify("");
                  } catch (e: any) {
                    notify(e.message);
                  }
                }}
              >
                Try Guest Demo <ArrowRight />
              </button>
              <small style={{ textAlign: "center" }}>
                Live AWS sandbox (pre-seeded Delhi data · no sign-in needed)
              </small>
            </div>
          )}
        </article>
        {toast}
      </main>
    );
  if (!board)
    return (
      <main>
        <h2>Connecting to Blanket Run…</h2>
        {toast}
      </main>
    );
  const { state: s, person: p } = board,
    user = p.id;
  const admin = ["coordinator", "admin"].includes(p.role),
    runner = admin || p.role === "volunteer",
    manager = admin || p.role === "point_manager",
    staff = admin || p.role === "shelter_staff";
  const enabled = [true, manager, runner, staff, admin, admin, local && admin];
  const current = enabled[page] ? page : 0;
  const runs = s.claims.filter(active),
    mine = runs.filter((c) => c.user === user),
    moving = runs.filter((c) => c.status !== "Reserved"),
    alerts = runs.filter((c) => c.surplus),
    errors = audit(s);
  const available = sum(s.lots, (l) => (clean(l) ? stock(s, l).left : 0)),
    held = sum(s.lots, (l) => (l.condition === "Needs wash" ? l.qty : 0)),
    delivered = sum(s.lots, (l) => stock(s, l).delivered);
  const candidates = matches(s, user),
    vehicle = mode(s, user),
    used = load(s, user);
  const locationName = (id: string) => site(s, id)?.name || id;
  const chip = (x: string) => (
    <span className={"chip " + x.split(" ")[0]}>{x}</span>
  );
  const photo = !local && (
    <label>
      Optional photo
      <input name="photo" type="file" accept="image/*" />
    </label>
  );
  const viewPhoto = (key?: string) =>
    key && (
      <button
        type="button"
        onClick={async () => {
          try {
            const r = await api("/api/uploads/view", { key });
            window.open(r.url, "_blank", "noopener,noreferrer");
          } catch (e: any) {
            notify(e.message);
          }
        }}
      >
        View photo
      </button>
    );
  const selector = (kind: string) => (
    <label>
      {kind === "point" ? "Collection point" : t("Shelter", "आश्रय")}
      <select name="site" required>
        {s.sites
          .filter((x) => x.kind === kind && (admin || x.id === p.site))
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} · {x.id}
            </option>
          ))}
      </select>
    </label>
  );
  const gear = (
    <>
      <Select
        name="item"
        label={t("Item", "वस्तु")}
        options={Object.keys(weights)}
      />
      <Select name="size" label="Size" options={sizes} />
      <Select
        name="warmth"
        label={t("Warmth", "गर्माहट")}
        value={4}
        options={["1", "2", "3", "4", "5"]}
      />
      <label>
        {t("Quantity", "मात्रा")}
        <input type="number" name="qty" min="1" defaultValue="10" required />
      </label>
    </>
  );
  const submitForm =
    (op: string, more = {}) =>
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      submit(op, { ...values(e.currentTarget), ...more }, e.currentTarget);
    };
  function needCard(n: Need) {
    const a = demand(s, n);
    return (
      <section key={n.id}>
        <div className="between">
          <b>{locationName(n.site)}</b>
          {chip(n.open ? n.priority : "Paused")}
        </div>
        <p>
          {n.item} · {n.size} · Warmth {n.warmth}+{" "}
        </p>
        <div className="bar">
          <i style={{ width: (100 * a.delivered) / (n.qty || 1) + "%" }} />
          <i style={{ width: (100 * a.incoming) / (n.qty || 1) + "%" }} />
        </div>
        <small>
          {a.delivered} delivered · {a.incoming} incoming · {a.gap} short of{" "}
          {n.qty}
        </small>
        {current === 3 && (admin || n.site === p.site) && (
          <>
            <p>
              {runs
                .filter((c) => c.need === n.id)
                .map((c) => c.user + " × " + c.qty + " · " + c.status)
                .join(" / ")}
            </p>
            <div className="row">
              <button
                onClick={() => {
                  impact(a.extra);
                  modal(n.id);
                }}
              >
                {t("Edit need", "बदलें")}
              </button>
              <button onClick={() => submit("rotate", { need: n.id })}>
                Rotate PIN
              </button>
              {(local || p.scope === "demo#south_delhi") &&
                n.id.startsWith("N") && <small>Demo PIN 2468</small>}
            </div>
          </>
        )}
      </section>
    );
  }
  const selected = s.needs.find((n) => n.id === dialog);
  function lotCard(l: Lot) {
    const x = stock(s, l),
      opts = candidates.filter((m) => m.l.id === l.id);
    return (
      <section key={l.id}>
        <div className="between">
          <b>
            {l.item} × {x.left}
          </b>
          {chip(l.condition)}
        </div>
        <p>
          {locationName(l.site)} · {l.size} · Warmth {l.warmth}
        </p>
        <small>
          {l.id} · {x.reserved} reserved · {x.moving} moving · {x.delivered}{" "}
          delivered
        </small>
        {viewPhoto(l.photo)}
        {current === 1 ? (
          <div className="row">
            <QRCodeSVG value={l.id} size={48} marginSize={2} />
            {l.condition === "Needs wash" && (
              <button onClick={() => submit("wash", { lot: l.id })}>
                Mark washed
              </button>
            )}
          </div>
        ) : runner && opts.length > 0 ? (
          <form
            className="inline"
            onSubmit={submitForm("claim", { lot: l.id })}
          >
            <select aria-label="Destination" name="need">
              {opts.map((m) => (
                <option value={m.n.id} key={m.n.id}>
                  {locationName(m.n.site)} · {m.km.toFixed(1)} km
                </option>
              ))}
            </select>
            <button className="primary">{t("Claim", "आरक्षित करें")}</button>
          </form>
        ) : null}
      </section>
    );
  }
  function runCard(c: Claim) {
    const l = s.lots.find((x) => x.id === c.lot)!,
      n = s.needs.find((x) => x.id === c.need)!,
      dest = site(s, n.site);
    const act = (op: string) => submit(op, { claim: c.id });
    return (
      <section key={c.id}>
        <div className="between">
          <b>
            {c.user} · {c.qty} {l.item}
          </b>
          {chip(c.status)}
        </div>
        <p>
          {locationName(l.site)} → {dest.name}
        </p>
        <small>
          {l.id} ·{" "}
          {c.status === "Reserved"
            ? Math.max(0, Math.ceil((c.expires - Date.now()) / 60000)) +
              " min left"
            : dest.ward}
        </small>
        {!!c.surplus && (
          <div className="warning">
            <TriangleAlert /> {c.surplus} surplus · Shelter demand changed
            {current === 2 && (
              <>
                {matches(s, user, c).map((m) => (
                  <button
                    key={m.n.id}
                    onClick={() =>
                      submit("reroute", { claim: c.id, need: m.n.id })
                    }
                  >
                    {m.qty === c.qty ? "Redirect" : "Split"} {m.qty} →{" "}
                    {locationName(m.n.site)} · {m.km.toFixed(1)} km
                  </button>
                ))}
                {!c.ack && (
                  <button onClick={() => act("ack")}>Acknowledge</button>
                )}
                <small>Return to the hub if no alternative fits.</small>
              </>
            )}
          </div>
        )}
        {current === 2 && (
          <>
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.google.com/maps/search/?api=1&query=" +
                [c.status === "Reserved" ? site(s, l.site) : dest].map(
                  (d) => d.lat + "," + d.lng,
                )
              }
            >
              Directions <ArrowUpRight />
            </a>
            {!c.surplus &&
              (c.status === "Reserved" ? (
                <form onSubmit={submitForm("pickup", { claim: c.id })}>
                  <div className="pair">
                    <label>
                      Actual count
                      <input
                        type="number"
                        name="qty"
                        defaultValue={c.qty}
                        required
                        min={1}
                        max={c.qty}
                      />
                    </label>
                    <Select
                      name="reason"
                      label="If short"
                      options={["Missing", "Damp", "Damaged"]}
                    />
                  </div>
                  <button className="primary">
                    {t("Confirm pickup", "संग्रह की पुष्टि")}
                  </button>
                </form>
              ) : c.status === "Collected" ? (
                <button className="primary" onClick={() => act("transit")}>
                  {t("Start delivery", "डिलीवरी शुरू करें")}
                </button>
              ) : (
                <form onSubmit={submitForm("deliver", { claim: c.id })}>
                  <label>
                    {t("Shelter PIN", "आश्रय पिन")}
                    <input
                      name="pin"
                      required
                      inputMode="numeric"
                      pattern="[0-9]{4}"
                      placeholder="4 digits"
                    />
                  </label>
                  {photo}
                  <button className="primary">
                    {t("Confirm delivery", "डिलीवरी की पुष्टि")}
                  </button>
                </form>
              ))}
            <div className="row">
              {c.status === "Reserved" && !c.extended && (
                <button onClick={() => act("extend")}>+30 min</button>
              )}
              <button
                onClick={() => {
                  if (
                    confirm(
                      c.status === "Reserved"
                        ? "Release reservation?"
                        : "Are the items back at the collection point?",
                    )
                  )
                    act("release");
                }}
              >
                {c.status === "Reserved" ? "Release" : "Confirm return"}
              </button>
            </div>
          </>
        )}
      </section>
    );
  }
  const kpis = [
    [Package, "Available", available, "Clean items"],
    [Shirt, "Quarantined", held, "Awaiting wash"],
    [Truck, "In transit", sum(moving, (c) => c.qty), moving.length + " runs"],
    [CheckCircle2, "Delivered", delivered, "Verified items"],
  ] as const;
  const title = [
    t("Operations overview", "कार्य अवलोकन"),
    "Donation intake",
    t("My route", "मेरा मार्ग"),
    t("Shelter needs", "आश्रय की ज़रूरतें"),
    "Relief coverage",
    "Inventory audit",
    "Verification lab",
  ][current];
  const boardList = (
    <article>
      <h2>
        Matched pickups{" "}
        <span>{new Set(candidates.map((x) => x.l.id)).size}</span>
      </h2>
      {!candidates.length && (
        <p>No whole bundles fit your vehicle and open requests.</p>
      )}
      {[...new Set(candidates.map((x) => x.l))].map(lotCard)}
    </article>
  );
  return (
    <>
      <aside className={menu ? "open" : ""}>
        {brand}
        <small>WORKSPACE</small>
        {pages.map((name, i) => {
          const Icon = icons[i];
          return (
            enabled[i] && (
              <button
                className={current === i ? "active" : ""}
                key={i}
                onClick={() => go(i)}
              >
                <Icon />
                {hi ? hindi[i] : name}
                {i === 2 && !!mine.length && <span>{mine.length}</span>}
              </button>
            )
          );
        })}
        <footer>
          <button
            onClick={() => {
              lang(!hi);
              localStorage.lang = hi ? "en" : "hi";
            }}
          >
            <Languages />
            {hi ? "English" : "हिन्दी"}
          </button>
          <button onClick={logout}>
            <LogOut />
            {local ? "Switch profile" : "Sign out"}
          </button>
          <div className="row">
            <strong>{user[0]}</strong>
            <div>
              <b>{user.slice(0, 15)}</b>
              <small>{local ? "Local demo" : isGuest() ? "Guest sandbox" : p.role}</small>
            </div>
          </div>
        </footer>
      </aside>
      <main>
        <header>
          <button className="hamb" onClick={() => toggle(!menu)}>
            <Menu />
          </button>
          <div className="row">
            <MapPin />
            {local ? "South Delhi" : p.scope} <ChevronRight /> {pages[current]}
          </div>
          <div className="row">
            {s.low != null && (
              <small>
                <Snowflake /> {s.low}°C {local ? "sample" : "low"}
              </small>
            )}
            {chip(online ? "Live" : "Offline")}
          </div>
        </header>
        <div className="between intro">
          <h1>{title}</h1>
          {manager && current === 0 && (
            <button className="primary" onClick={() => go(1)}>
              <Plus /> Add donation
            </button>
          )}
          {admin && [1, 3].includes(current) && (
            <button onClick={() => modal("site")}>
              <Plus /> Add site
            </button>
          )}
        </div>
        {!!pending.length && (
          <div className="warning">
            Queued offline · {pending.length} pending{" "}
            {conflict && (
              <>
                <p>
                  {conflict} · Tried {pending[0].body.op} at v
                  {pending[0].body.version} · Board now v{s.version}
                </p>
                <button
                  onClick={async () => {
                    await remove(pending[0].key);
                    pause("");
                    refresh();
                  }}
                >
                  Discard first and review
                </button>
              </>
            )}
          </div>
        )}
        {!!alerts.length && current === 0 && (
          <div className="warning">
            {sum(alerts, (c) => c.surplus)} items need redirection ·{" "}
            {alerts.map((c) => c.user).join(", ")}
          </div>
        )}
        <fieldset disabled={busy}>
          {[0, 4].includes(current) && (
            <div className="kpis">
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
          {current === 0 && (
            <>
              <div className="grid wide">
                <article className="mapbox">
                  <div className="between">
                    <h2>Dispatch map</h2>
                    <small>◆ Hub　⌂ Shelter</small>
                  </div>
                  <WinterMap s={s} />
                </article>
                <article className="scroll">
                  <h2>
                    Active runs <span>{runs.length}</span>
                  </h2>
                  {runs.map(runCard)}
                  {!runs.length && <p>No pickups in progress</p>}
                </article>
              </div>
              <div className="grid">
                <article>
                  <h2>Collection points</h2>
                  {s.sites
                    .filter((x) => x.kind === "point")
                    .map((x) => (
                      <section key={x.id}>
                        <b>{x.name}</b>
                        <p>
                          {s.lots
                            .filter(
                              (l) =>
                                l.site === x.id && clean(l) && stock(s, l).left,
                            )
                            .map((l) => stock(s, l).left + " " + l.item)
                            .join(" · ") || "No clean stock"}
                        </p>
                      </section>
                    ))}
                </article>
                <article>
                  <h2>Shelter needs</h2>
                  {s.needs.map(needCard)}
                </article>
                {boardList}
              </div>
            </>
          )}
          {current === 1 && (
            <div className="grid two">
              <article>
                <h2>Log a donation</h2>
                <form onSubmit={submitForm("intake")}>
                  {selector("point")}
                  <div className="pair">
                    {gear}
                    <Select
                      name="condition"
                      label="Condition"
                      options={conditions}
                    />
                    <label>
                      Bundle size
                      <input
                        type="number"
                        min="1"
                        defaultValue={10}
                        name="bundle"
                        required
                      />
                    </label>
                  </div>
                  {photo}
                  <button className="primary">Create bundles</button>
                </form>
              </article>
              <article className="labels">
                <div className="between">
                  <h2>Bag labels</h2>
                  <button onClick={() => print()}>
                    <Printer /> Print
                  </button>
                </div>
                {s.lots.filter((l) => stock(s, l).left).map(lotCard)}
              </article>
            </div>
          )}
          {current === 2 && (
            <>
              <article>
                <div className="between">
                  <h2>
                    {t("Vehicle capacity", "वाहन क्षमता")} · {used} /{" "}
                    {vehicles[vehicle]}
                  </h2>
                  <select
                    aria-label="Vehicle"
                    value={vehicle}
                    onChange={(e) =>
                      submit("shift", { vehicle: e.target.value })
                    }
                  >
                    {Object.keys(vehicles).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div className="bar">
                  <i
                    style={{ width: (100 * used) / vehicles[vehicle] + "%" }}
                  />
                </div>
              </article>
              <div className="grid two">
                <article>
                  <h2>{t("My stops", "मेरे पड़ाव")}</h2>
                  {mine.map(runCard)}
                  {!mine.length && (
                    <p>Claim a matched pickup to start a run.</p>
                  )}
                </article>
                {boardList}
              </div>
            </>
          )}
          {current === 3 && (
            <div className="grid two">
              <article>
                <h2>{t("Post a request", "नई ज़रूरत")}</h2>
                <form onSubmit={submitForm("need")}>
                  {selector("shelter")}
                  <div className="pair">{gear}</div>
                  <Select name="priority" label="Priority" options={urgency} />
                  <button className="primary">
                    {t("Create request", "अनुरोध भेजें")}
                  </button>
                </form>
              </article>
              <article>
                <h2>{t("Current requests", "वर्तमान अनुरोध")}</h2>
                {s.needs.map(needCard)}
              </article>
            </div>
          )}
          {current === 4 && (
            <article>
              <h2>Handover records</h2>
              {s.claims
                .filter((c) => c.status === "Delivered")
                .map((c) => (
                  <section key={c.id}>
                    <b>
                      {c.user} · {c.qty} items ·{" "}
                      {locationName(s.needs.find((n) => n.id === c.need)!.site)}
                    </b>
                    <p>
                      {Math.round(((c.done || c.created) - c.created) / 60000)}{" "}
                      min from claim to delivery
                    </p>
                    {viewPhoto(c.photo)}
                  </section>
                ))}
              <h2>Unmet needs by ward</h2>
              {s.sites
                .filter((x) => x.kind === "shelter")
                .map((x) => (
                  <section key={x.id}>
                    <b>
                      {x.ward} · {x.name}
                    </b>
                    {s.needs.filter((n) => n.site === x.id).map(needCard)}
                  </section>
                ))}
            </article>
          )}
          {current === 5 && (
            <article>
              <h2>
                <ShieldCheck />{" "}
                {errors.length ? errors.join(", ") : "All 6 checks passed"} · v
                {s.version}
              </h2>
              <a
                download="audit.json"
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify({ s, errors }))
                }
              >
                Download snapshot
              </a>
              <input
                placeholder="Filter by event, ID or volunteer"
                onChange={(e) => search(e.target.value)}
              />
              {s.events
                .filter((x) =>
                  JSON.stringify(x)
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )
                .map((x) => (
                  <section key={x.id}>
                    <small>
                      {clock(x.time)} · {x.user}
                    </small>
                    <b>{x.detail}</b>
                  </section>
                ))}
            </article>
          )}
          {current === 6 && <Lab />}
        </fieldset>
        {dialog && (
          <div className="overlay">
            <article>
              <button onClick={() => modal("")}>Close ×</button>
              {selected ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = values(e.currentTarget);
                    submit("edit", {
                      ...f,
                      open: f.open === "on",
                      need: selected.id,
                    });
                  }}
                  onChange={(e) => {
                    const f = values(e.currentTarget),
                      a = demand(s, selected);
                    impact(
                      Math.max(
                        0,
                        a.incoming -
                          (f.open
                            ? Math.max(0, Number(f.qty) - a.delivered)
                            : 0),
                      ),
                    );
                  }}
                >
                  <h2>
                    {locationName(selected.site)} · {selected.item}
                  </h2>
                  <label>
                    Required total
                    <input
                      type="number"
                      min={0}
                      name="qty"
                      defaultValue={selected.qty}
                      required
                    />
                  </label>
                  <Select
                    name="priority"
                    label="Priority"
                    value={selected.priority}
                    options={urgency}
                  />
                  <label>
                    <input
                      type="checkbox"
                      name="open"
                      defaultChecked={selected.open}
                    />{" "}
                    Intake open
                  </label>
                  <p>{preview} incoming items will need redirection</p>
                  <button className="primary">Save need</button>
                </form>
              ) : (
                <form onSubmit={submitForm("site")}>
                  <Select
                    name="kind"
                    label="Site type"
                    options={["point", "shelter"]}
                  />
                  {["name", "ward", "lat", "lng"].map((x) => (
                    <label key={x}>
                      {x === "lat"
                        ? "Latitude"
                        : x === "lng"
                          ? "Longitude"
                          : x[0].toUpperCase() + x.slice(1)}
                      <input
                        name={x}
                        type={x === "lat" || x === "lng" ? "number" : "text"}
                        step={x === "lat" || x === "lng" ? "any" : undefined}
                        placeholder={
                          x === "lat"
                            ? "28.55"
                            : x === "lng"
                              ? "77.22"
                              : undefined
                        }
                        required
                      />
                    </label>
                  ))}
                  <button className="primary">Save site</button>
                </form>
              )}
            </article>
          </div>
        )}
        {toast}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
