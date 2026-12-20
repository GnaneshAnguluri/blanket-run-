import React, { useEffect, useState } from "react";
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
import type {
  ShelterWeatherRecord,
  WeatherConfig,
} from "../../packages/weather-types";
import { local } from "../api";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { PhotoButton, Select, StatusBadge, values } from "./Shared";
import { useWeatherContext } from "./weather/weatherContext";

export function ActiveRunCard({
  s,
  claim: c,
  user,
  busy,
  submit,
  onReturn,
  weatherMap: weatherMapProp,
  weatherConfig: weatherConfigProp,
  t: _t,
}: {
  s: State;
  claim: Claim;
  user: string;
  busy: boolean;
  submit: SubmitFn;
  onReturn: (c: Claim) => void;
  weatherMap?: Record<string, ShelterWeatherRecord>;
  weatherConfig?: WeatherConfig;
  t: (a: string, b: string) => string;
}) {
  const { t, hi, itemName, statusName } = useI18n();
  const wx = useWeatherContext();
  const weatherMap = weatherMapProp ?? wx.weatherMap;
  const weatherConfig = weatherConfigProp ?? wx.weatherConfig;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (c.status !== "Reserved") return;
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [c.status]);
  const l = (s.lots ?? []).find((x) => x.id === c.lot);
  const n = (s.needs ?? []).find((x) => x.id === c.need);
  if (!l || !n) return null;
  const dest = site(s, n.site);
  const origin = site(s, l.site);
  const locationName = (id: string) => site(s, id)?.name || id;
  const act = (op: string) => submit(op, { claim: c.id });
  const target = c.status === "Reserved" ? origin : dest;
  const hasTargetCoords =
    !!target && Number.isFinite(target.lat) && Number.isFinite(target.lng);
  const redirectOptions = c.surplus
    ? matches(s, user, c, weatherMap, weatherConfig)
    : [];
  const minsLeft = Math.max(0, Math.ceil((c.expires - now) / 60000));
  const reservationExpired = c.status === "Reserved" && minsLeft <= 0;
  const shortReasons = [
    { value: "Missing", label: t("Missing", "गायब") },
    { value: "Damp", label: t("Damp", "गीला") },
    { value: "Damaged", label: statusName("Damaged") },
  ];

  return (
    <section className="op-item">
      <div className="between">
        <b>
          {c.user} · {c.qty} {itemName(l.item)}
        </b>
        <StatusBadge label={statusName(c.status)} tone={c.status} />
      </div>
      <small>
        {locationName(l.site)} -&gt; {dest?.name || n.site}
      </small>
      <small className="tabular">
        {l.id} ·{" "}
        {c.status === "Reserved"
          ? hi
            ? `${minsLeft} मिनट शेष`
            : `${minsLeft} min left`
          : dest?.ward || ""}
      </small>

      {!!c.surplus && (
        <div className="warning stack-sm">
          <div className="row">
            <TriangleAlert />{" "}
            {hi
              ? `${c.surplus} अधिशेष - आश्रय स्थल की मांग बदली`
              : `${c.surplus} surplus - Shelter demand changed`}
          </div>
          <div className="row">
            {redirectOptions.map((m) => (
              <button
                key={m.n.id}
                type="button"
                className="sm"
                disabled={busy}
                title={m.weatherExplanation}
                onClick={() => submit("reroute", { claim: c.id, need: m.n.id })}
              >
                {m.qty === c.qty ? t("Redirect", "मोड़ें") : t("Split", "बाँटें")} {m.qty} -&gt;{" "}
                {locationName(m.n.site)} ({Number.isFinite(m.km) ? `${m.km.toFixed(1)} ${t("km straight-line", "किमी सीधी दूरी")}` : t("distance unavailable", "दूरी अनुपलब्ध")})
                {typeof m.weatherTempC === "number" ? ` · ${m.weatherTempC.toFixed(1)}°C` : ""}
              </button>
            ))}
            {!c.ack && (
              <button type="button" className="sm" disabled={busy} onClick={() => act("ack")}>
                {t("Acknowledge", "स्वीकार करें")}
              </button>
            )}
          </div>
          <small>{t("Return to the hub if no alternative fits.", "कोई विकल्प उपयुक्त न होने पर संग्रह केंद्र पर लौटें।")}</small>
        </div>
      )}

      {hasTargetCoords && target && (
        <a
          className="directions-link"
          target="_blank"
          rel="noopener noreferrer"
          href={`https://www.google.com/maps/search/?api=1&query=${target.lat},${target.lng}`}
        >
          {t("Directions", "दिशा-निर्देश")} <ArrowUpRight />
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
                {t("Actual count", "वास्तविक गिनती")}
                <input type="number" name="qty" defaultValue={c.qty} required min={1} max={c.qty} disabled={reservationExpired} />
              </label>
              <Select name="reason" label={t("If short", "कम होने पर कारण")} options={shortReasons} />
            </div>
            <button className="primary" disabled={busy || reservationExpired}>
              {reservationExpired ? t("Reservation expired", "आरक्षण समाप्त") : t("Confirm pickup", "संग्रह की पुष्टि")}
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
              {t("Shelter PIN", "आश्रय स्थल पिन")}
              <input name="pin" required inputMode="numeric" pattern="[0-9]{4}" placeholder={t("4 digits", "4 अंक")} />
            </label>
            {!local && (
              <label>
                {t("Optional photo (JPEG/PNG under 5 MB)", "वैकल्पिक फ़ोटो (5 MB से कम JPEG/PNG)")}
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
          <button type="button" className="sm" disabled={busy || reservationExpired} onClick={() => act("extend")}>
            {t("+30 min", "+30 मिनट")}
          </button>
        )}
        <button type="button" className="sm danger" disabled={busy} onClick={() => onReturn(c)}>
          {c.status === "Reserved" ? t("Release", "मुक्त करें") : t("Confirm return", "वापसी की पुष्टि करें")}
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
  t: _t,
}: {
  s: State;
  lot: Lot;
  options: MatchResult[];
  busy: boolean;
  submit: SubmitFn;
  t: (a: string, b: string) => string;
}) {
  const { t, hi, itemName, sizeName, statusName } = useI18n();
  const x = stock(s, l);
  const locationName = (id: string) => site(s, id)?.name || id;
  const [selectedNeedId, setSelectedNeedId] = useState(opts[0]?.n.id ?? "");
  useEffect(() => {
    if (!opts.some((m) => m.n.id === selectedNeedId)) {
      setSelectedNeedId(opts[0]?.n.id ?? "");
    }
  }, [opts, selectedNeedId]);
  const selectedMatch = opts.find((m) => m.n.id === selectedNeedId) ?? opts[0];
  return (
    <section className="op-item">
      <div className="between">
        <b>
          {itemName(l.item)} x {x.left}
        </b>
        <StatusBadge label={statusName(l.condition)} tone={l.condition} />
      </div>
      <small>
        {locationName(l.site)} · {sizeName(l.size)} · {t("Warmth", "गर्माहट")} {l.warmth} · {l.id}
      </small>
      <small className="tabular">
        {hi
          ? `${x.reserved} आरक्षित · ${x.moving} मार्ग में · ${x.delivered} वितरित`
          : `${x.reserved} reserved · ${x.moving} moving · ${x.delivered} delivered`}
      </small>
      {selectedMatch?.weatherExplanation && (
        <small>{selectedMatch.weatherExplanation}</small>
      )}
      {l.photo && (
        <div className="row">
          <PhotoButton photoKey={l.photo} title={`${t("Lot", "लॉट")} ${l.id}`} />
        </div>
      )}
      {opts.length > 0 && (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            submit("claim", { lot: l.id, need: selectedNeedId }, e.currentTarget);
          }}
        >
          <select
            aria-label={t("Destination", "गंतव्य")}
            name="need"
            value={selectedNeedId}
            onChange={(e) => setSelectedNeedId(e.target.value)}
          >
            {opts.map((m) => (
              <option value={m.n.id} key={m.n.id}>
                {locationName(m.n.site)} ({Number.isFinite(m.km) ? `${m.km.toFixed(1)} ${t("km straight-line", "किमी सीधी दूरी")}` : t("distance unavailable", "दूरी अनुपलब्ध")})
                {typeof m.weatherTempC === "number" ? ` · ${m.weatherTempC.toFixed(1)}°C` : ""}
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
