import React from "react";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import {
  type Claim,
  type Lot,
  type MatchResult,
  type State,
  matches,
  site,
  stock,
} from "../../packages/shared";
import { local } from "../api";
import type { SubmitFn } from "./AdminViews";
import { PhotoButton, Select, StatusBadge, values } from "./Shared";

export function ActiveRunCard({
  s,
  claim: c,
  user,
  busy,
  submit,
  onReturn,
  t,
}: {
  s: State;
  claim: Claim;
  user: string;
  busy: boolean;
  submit: SubmitFn;
  onReturn: (c: Claim) => void;
  t: (a: string, b: string) => string;
}) {
  const l = s.lots.find((x) => x.id === c.lot);
  const n = s.needs.find((x) => x.id === c.need);
  if (!l || !n) return null;
  const dest = site(s, n.site);
  const origin = site(s, l.site);
  const locationName = (id: string) => site(s, id)?.name || id;
  const act = (op: string) => submit(op, { claim: c.id });
  const target = c.status === "Reserved" ? origin : dest;
  const redirectOptions = c.surplus ? matches(s, user, c) : [];

  return (
    <section className="op-item">
      <div className="between">
        <b>
          {c.user} · {c.qty} {l.item}
        </b>
        <StatusBadge label={c.status} />
      </div>
      <small>
        {locationName(l.site)} -&gt; {dest?.name || n.site}
      </small>
      <small className="tabular">
        {l.id} ·{" "}
        {c.status === "Reserved"
          ? Math.max(0, Math.ceil((c.expires - Date.now()) / 60000)) + " min left"
          : dest?.ward || ""}
      </small>

      {!!c.surplus && (
        <div className="warning stack-sm">
          <div className="row">
            <TriangleAlert /> {c.surplus} surplus - Shelter demand changed
          </div>
          <div className="row">
            {redirectOptions.map((m) => (
              <button
                key={m.n.id}
                type="button"
                className="sm"
                disabled={busy}
                onClick={() => submit("reroute", { claim: c.id, need: m.n.id })}
              >
                {m.qty === c.qty ? "Redirect" : "Split"} {m.qty} -&gt;{" "}
                {locationName(m.n.site)} ({m.km.toFixed(1)} km)
              </button>
            ))}
            {!c.ack && (
              <button type="button" className="sm" disabled={busy} onClick={() => act("ack")}>
                Acknowledge
              </button>
            )}
          </div>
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
              submit("pickup", { claim: c.id, qty: Number(f.qty), reason: f.reason }, e.currentTarget);
            }}
          >
            <div className="pair">
              <label>
                Actual count
                <input type="number" name="qty" defaultValue={c.qty} required min={1} max={c.qty} />
              </label>
              <Select name="reason" label="If short" options={["Missing", "Damp", "Damaged"]} />
            </div>
            <button className="primary" disabled={busy}>
              {t("Confirm pickup", "संग्रह की पुष्टि")}
            </button>
          </form>
        ) : c.status === "Collected" ? (
          <button type="button" className="primary" disabled={busy} onClick={() => act("transit")}>
            {t("Start delivery", "डिलीवरी शुरू करें")}
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = values(e.currentTarget);
              submit("deliver", { claim: c.id, pin: String(f.pin || ""), photo: f.photo }, e.currentTarget);
            }}
          >
            <label>
              {t("Shelter PIN", "आश्रय पिन")}
              <input name="pin" required inputMode="numeric" pattern="[0-9]{4}" placeholder="4 digits" />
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

      <div className="row mt-4">
        {c.status === "Reserved" && !c.extended && (
          <button type="button" className="sm" disabled={busy} onClick={() => act("extend")}>
            +30 min
          </button>
        )}
        <button type="button" className="sm danger" disabled={busy} onClick={() => onReturn(c)}>
          {c.status === "Reserved" ? "Release" : "Confirm return"}
        </button>
      </div>
    </section>
  );
}

export function MatchedLotCard({
  s,
  lot: l,
  options: opts,
  busy,
  submit,
  t,
}: {
  s: State;
  lot: Lot;
  options: MatchResult[];
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
  const x = stock(s, l);
  const locationName = (id: string) => site(s, id)?.name || id;
  return (
    <section className="op-item">
      <div className="between">
        <b>
          {l.item} x {x.left}
        </b>
        <StatusBadge label={l.condition} />
      </div>
      <small>
        {locationName(l.site)} · {l.size} · Warmth {l.warmth} · {l.id}
      </small>
      <small className="tabular">
        {x.reserved} reserved · {x.moving} moving · {x.delivered} delivered
      </small>
      {l.photo && (
        <div className="row">
          <PhotoButton photoKey={l.photo} title={`Lot ${l.id}`} />
        </div>
      )}
      {opts.length > 0 && (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const f = values(e.currentTarget);
            submit("claim", { lot: l.id, need: String(f.need || "") }, e.currentTarget);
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
