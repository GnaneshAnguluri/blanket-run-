import React, { useMemo, useState } from "react";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import {
  type Claim,
  type Lot,
  type Person,
  type State,
  active,
  audit,
  load,
  matches,
  mode,
  site,
  stock,
  userSiteIds,
  vehicles,
} from "../../packages/shared";
import { api, local } from "../api";
import type { SubmitFn } from "./AdminViews";
import {
  Chip,
  ConfirmDialog,
  EmptyState,
  PhotoButton,
  Select,
  formatDateTime,
  roleLabel,
  siteNames,
  values,
} from "./Shared";

export function RouteView({
  s,
  person,
  busy,
  submit,
  t,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
  const user = person.id;
  const [viewTab, setViewTab] = useState<"stops" | "history">("stops");
  const [returnTarget, setReturnTarget] = useState<Claim | null>(null);

  const runs = useMemo(() => s.claims.filter(active), [s.claims]);
  const mine = useMemo(() => runs.filter((c) => c.user === user), [runs, user]);
  const historyClaims = useMemo(
    () =>
      s.claims
        .filter((c) => c.user === user && !active(c))
        .sort((a, b) => (b.done ?? b.created) - (a.done ?? a.created)),
    [s.claims, user],
  );
  const candidates = useMemo(() => matches(s, user), [s, user]);
  const candidateLots = useMemo(
    () => Array.from(new Set(candidates.map((x) => x.l))),
    [candidates],
  );
  const vehicle = mode(s, user);
  const used = load(s, user);
  const locationName = (id: string) => site(s, id)?.name || id;

  function renderRunCard(c: Claim) {
    const l = s.lots.find((x) => x.id === c.lot);
    const n = s.needs.find((x) => x.id === c.need);
    if (!l || !n) return null;
    const dest = site(s, n.site);
    const origin = site(s, l.site);
    const act = (op: string) => submit(op, { claim: c.id });
    const target = c.status === "Reserved" ? origin : dest;
    const redirectOptions = c.surplus ? matches(s, user, c) : [];

    return (
      <section key={c.id}>
        <div className="between">
          <b>
            {c.user} | {c.qty} {l.item}
          </b>
          <Chip label={c.status} />
        </div>
        <p>
          {locationName(l.site)} -&gt; {dest?.name || n.site}
        </p>
        <small>
          {l.id} |{" "}
          {c.status === "Reserved"
            ? Math.max(0, Math.ceil((c.expires - Date.now()) / 60000)) +
              " min left"
            : dest?.ward || ""}
        </small>

        {!!c.surplus && (
          <div className="warning">
            <div className="row">
              <TriangleAlert /> {c.surplus} surplus - Shelter demand changed
            </div>
            {redirectOptions.map((m) => (
              <button
                key={m.n.id}
                type="button"
                disabled={busy}
                onClick={() => submit("reroute", { claim: c.id, need: m.n.id })}
              >
                {m.qty === c.qty ? "Redirect" : "Split"} {m.qty} -&gt;{" "}
                {locationName(m.n.site)} ({m.km.toFixed(1)} km)
              </button>
            ))}
            {!c.ack && (
              <button type="button" disabled={busy} onClick={() => act("ack")}>
                Acknowledge
              </button>
            )}
            <small>Return to the hub if no alternative fits.</small>
          </div>
        )}

        {target && (
          <a
            className="directions-link"
            target="_blank"
            rel="noreferrer"
            href={`https://www.google.com/maps/search/?api=1&query=${target.lat},${target.lng}`}
          >
            Directions <ArrowUpRight />
          </a>
        )}

        {!c.surplus &&
          (c.status === "Reserved" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = values(e.currentTarget);
                submit(
                  "pickup",
                  {
                    claim: c.id,
                    qty: Number(f.qty),
                    reason: f.reason,
                  },
                  e.currentTarget,
                );
              }}
            >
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
              <button className="primary" disabled={busy}>
                {t("Confirm pickup", "संग्रह की पुष्टि")}
              </button>
            </form>
          ) : c.status === "Collected" ? (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => act("transit")}
            >
              {t("Start delivery", "डिलीवरी शुरू करें")}
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = values(e.currentTarget);
                submit(
                  "deliver",
                  {
                    claim: c.id,
                    pin: String(f.pin || ""),
                    photo: f.photo,
                  },
                  e.currentTarget,
                );
              }}
            >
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
              {!local && (
                <label>
                  Optional photo (JPEG/PNG under 5 MB)
                  <input name="photo" type="file" accept="image/*" />
                </label>
              )}
              <button className="primary" disabled={busy}>
                {t("Confirm delivery", "डिलीवरी की पुष्टि")}
              </button>
            </form>
          ))}

        <div className="row mt-12">
          {c.status === "Reserved" && !c.extended && (
            <button
              type="button"
              className="sm"
              disabled={busy}
              onClick={() => act("extend")}
            >
              +30 min
            </button>
          )}
          <button
            type="button"
            className="sm danger"
            disabled={busy}
            onClick={() => setReturnTarget(c)}
          >
            {c.status === "Reserved" ? "Release" : "Confirm return"}
          </button>
        </div>
      </section>
    );
  }

  function renderLotCard(l: Lot) {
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
          {l.id} | {x.reserved} reserved | {x.moving} moving | {x.delivered}{" "}
          delivered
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
  }

  return (
    <div className="stack">
      <article>
        <div className="between">
          <h2>
            {t("Vehicle capacity", "वाहन क्षमता")} | {used} /{" "}
            {vehicles[vehicle]}
          </h2>
          <select
            aria-label="Vehicle"
            value={vehicle}
            disabled={busy}
            onChange={(e) => submit("shift", { vehicle: e.target.value })}
          >
            {Object.keys(vehicles).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
        <div className="bar">
          <i style={{ width: (100 * used) / vehicles[vehicle] + "%" }} />
        </div>
      </article>

      <div className="grid two">
        <article>
          <div className="between">
            <h2>{t("My stops", "मेरे पड़ाव")}</h2>
            <div className="tabs" role="tablist" aria-label="Route tabs">
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === "stops"}
                className={viewTab === "stops" ? "tab active" : "tab"}
                onClick={() => setViewTab("stops")}
              >
                Active ({mine.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === "history"}
                className={viewTab === "history" ? "tab active" : "tab"}
                onClick={() => setViewTab("history")}
              >
                History ({historyClaims.length})
              </button>
            </div>
          </div>

          {viewTab === "stops" ? (
            mine.length > 0 ? (
              mine.map(renderRunCard)
            ) : (
              <p className="mt-12">Claim a matched pickup to start a run.</p>
            )
          ) : historyClaims.length > 0 ? (
            historyClaims.map((c) => {
              const l = s.lots.find((x) => x.id === c.lot);
              const n = s.needs.find((x) => x.id === c.need);
              return (
                <section key={c.id}>
                  <div className="between">
                    <b>
                      {c.qty} {l?.item || "items"} -&gt;{" "}
                      {n ? locationName(n.site) : c.need}
                    </b>
                    <Chip label={c.status} />
                  </div>
                  <small>
                    Claim {c.id} | {formatDateTime(c.done ?? c.created)}
                  </small>
                  <div className="row mt-8">
                    <PhotoButton
                      photoKey={c.photo}
                      title={`Delivery ${c.id}`}
                    />
                  </div>
                </section>
              );
            })
          ) : (
            <EmptyState title="No past deliveries yet" />
          )}
        </article>

        <article>
          <h2>
            Matched pickups <span>{candidateLots.length}</span>
          </h2>
          {!candidateLots.length && (
            <p className="mt-12">
              No whole bundles fit your vehicle and open requests.
            </p>
          )}
          {candidateLots.map(renderLotCard)}
        </article>
      </div>

      {returnTarget && (
        <ConfirmDialog
          title={
            returnTarget.status === "Reserved"
              ? "Release reservation"
              : "Confirm return to point"
          }
          description={
            returnTarget.status === "Reserved"
              ? "Release this reservation so another volunteer can claim it?"
              : "Are the items physically back at the collection point?"
          }
          confirmLabel={
            returnTarget.status === "Reserved" ? "Release" : "Confirm return"
          }
          danger
          busy={busy}
          onCancel={() => setReturnTarget(null)}
          onConfirm={async () => {
            await submit("release", { claim: returnTarget.id });
            setReturnTarget(null);
          }}
        />
      )}
    </div>
  );
}

export function ProfileView({
  s,
  person,
  busy,
  submit,
}: {
  s: State;
  person: Person;
  busy: boolean;
  submit: SubmitFn;
}) {
  const myProfile = s.profiles.find((x) => x.id === person.id);
  const myUser = s.users.find((u) => u.id === person.id);
  const assigned = userSiteIds(person);

  return (
    <div className="grid two">
      <article>
        <h2>Account details</h2>
        <p className="mt-8">
          Role, workspace scope, account status, and site assignments are
          managed by your administrator.
        </p>
        <div className="meta-grid mt-12">
          <div>
            <small>Username</small>
            <b>{person.id}</b>
          </div>
          <div>
            <small>Email</small>
            <b>{person.email || myUser?.email || "-"}</b>
          </div>
          <div>
            <small>Role</small>
            <Chip
              label={roleLabel[person.role] || person.role}
              tone={person.role}
            />
          </div>
          <div>
            <small>Account status</small>
            <Chip label={person.status ?? myUser?.status ?? "active"} />
          </div>
          <div>
            <small>Workspace scope</small>
            <b>{person.scope}</b>
          </div>
          <div>
            <small>Assigned sites</small>
            <b>
              {person.role === "point_manager" ||
              person.role === "shelter_staff"
                ? siteNames(s.sites, assigned)
                : "Org-wide / None"}
            </b>
          </div>
        </div>
      </article>

      <article>
        <h2>Edit my profile</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            submit("profile_update", {
              displayName: String(f.displayName || "").trim(),
              phone: String(f.phone || "").trim(),
              notes: String(f.notes || "").trim(),
            });
          }}
        >
          <label>
            Display name
            <input
              name="displayName"
              defaultValue={
                myProfile?.displayName ||
                person.displayName ||
                myUser?.displayName ||
                person.id
              }
              maxLength={80}
              required
            />
          </label>
          <label>
            Phone
            <input
              name="phone"
              defaultValue={myProfile?.phone || myUser?.phone || ""}
              maxLength={40}
              placeholder="Optional contact number"
            />
          </label>
          <label>
            Notes
            <textarea
              name="notes"
              rows={3}
              defaultValue={myProfile?.notes || ""}
              maxLength={500}
              placeholder="Availability, vehicle notes, or languages"
            />
          </label>
          <button className="primary" disabled={busy}>
            Save profile
          </button>
        </form>
      </article>
    </div>
  );
}

export function LabView() {
  const [report, setReport] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(n: number) {
    setBusy(true);
    try {
      const room = "lab-" + crypto.randomUUID();
      const send = (body?: Record<string, unknown>, who = "Karthik") =>
        api<{ state: State }>(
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
      const snapshot = async (): Promise<State> => (await send(undefined, "Karthik")).state;
      let s = await snapshot();
      const m = matches(s, "Lab")[0];
      if (!m) throw new Error("No initial matched bundle available for lab test");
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
              (e.status || "ERR") +
              " · " +
              Math.round(performance.now() - start) +
              "ms"
            );
          }
        }),
      );
      s = await snapshot();
      const c = s.claims.find((x) => x.user.startsWith("Runner"));
      if (!c) throw new Error("No winning claim found");
      const act = async (
        op: string,
        data: Record<string, unknown> = {},
        actor = c.user,
      ) => {
        await send({ op, claim: c.id, version: s.version, ...data }, actor);
        s = await snapshot();
      };
      await act("pickup", { qty: c.qty }, c.user);
      await act("transit", {}, c.user);
      await act(
        "edit",
        { need: c.need, qty: 4, priority: "Critical", open: true },
        "Karthik",
      );
      const changed = s.claims.find((x) => x.id === c.id)!;
      const target = matches(s, c.user, changed)[0];
      if (!target) throw new Error("No alternate need found for reroute");
      await act("reroute", { need: target.n.id }, c.user);
      setReport(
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
      setReport(e.message || "Lab run failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <h2>Concurrent claim test</h2>
      <p>
        Race for one isolated bundle, then reduce demand mid-route and split the
        delivery. Choose the number of volunteers.
      </p>
      <div className="row mt-12">
        {[2, 5, 10, 20].map((n) => (
          <button key={n} type="button" disabled={busy} onClick={() => run(n)}>
            {n} volunteers
          </button>
        ))}
      </div>
      <pre className="mt-12">{busy ? "Running..." : report}</pre>
    </article>
  );
}
