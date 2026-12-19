export const weights = {
  Blanket: 3,
  Jacket: 2,
  Sweater: 1.5,
  "Sleeping bag": 4,
  Cap: 0.5,
  Socks: 0.5,
};
export const vehicles = {
  Walk: 12,
  "Two-wheeler": 24,
  Auto: 60,
  Car: 90,
  Van: 240,
};
export const urgency = ["Normal", "High", "Critical"];
export const sizes = ["Any", "S", "M", "L", "XL", "Child"];
export const conditions = ["New", "Good", "Needs wash", "Damaged"];
export type Vehicle = keyof typeof vehicles;
export type Person = { id: string; role: string; scope: string; site?: string };
type Row = { id: string; scope: string };
export type Site = Row & {
  name: string;
  lat: number;
  lng: number;
  ward: string;
  kind: "point" | "shelter";
};
type Gear = Row & {
  site: string;
  item: keyof typeof weights;
  size: string;
  warmth: number;
  qty: number;
};
export type Lot = Gear & { condition: string; photo?: string };
export type Need = Gear & {
  priority: string;
  open: boolean;
  hash?: string;
  attempts?: number;
  lock?: number;
};
export type Claim = Row & {
  lot: string;
  need: string;
  user: string;
  qty: number;
  status:
    | "Reserved"
    | "Collected"
    | "En route"
    | "Delivered"
    | "Released"
    | "Expired";
  expires: number;
  created: number;
  done?: number;
  extended?: boolean;
  surplus: number;
  alert?: number;
  ack?: boolean;
  photo?: string;
};
export type State = {
  scope: string;
  version: number;
  sites: Site[];
  lots: Lot[];
  needs: Need[];
  claims: Claim[];
  profiles: { id: string; vehicle: Vehicle }[];
  events: { id: string; time: number; user: string; detail: string }[];
  low?: number;
};
export const sum = <T>(a: T[], fn: (t: T) => number) =>
  a.reduce((s, x) => s + fn(x), 0);
export const active = (c: Claim) =>
  ["Reserved", "Collected", "En route"].includes(c.status);
export const clean = (l: Lot) => ["New", "Good"].includes(l.condition);
export function counts(a: Claim[]) {
  const reserved = sum(a, (c) => (c.status === "Reserved" ? c.qty : 0)),
    moving = sum(a, (c) =>
      ["Collected", "En route"].includes(c.status) ? c.qty : 0,
    ),
    delivered = sum(a, (c) => (c.status === "Delivered" ? c.qty : 0));
  return {
    reserved,
    moving,
    delivered,
    incoming: reserved + moving,
    used: reserved + moving + delivered,
  };
}
export function stock(s: State, l: Lot) {
  const x = counts(s.claims.filter((c) => c.lot === l.id));
  return { ...x, left: l.qty - x.used };
}
export function demand(s: State, n: Need) {
  const x = counts(s.claims.filter((c) => c.need === n.id));
  return {
    ...x,
    gap: n.open ? Math.max(0, n.qty - x.used) : 0,
    extra: Math.max(
      0,
      x.incoming - (n.open ? Math.max(0, n.qty - x.delivered) : 0),
    ),
  };
}
export function site(s: State, id: string) {
  return s.sites.find((x) => x.id === id)!;
}
export function distance(a: Site, b: Site) {
  const r = Math.PI / 180,
    h =
      Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
      Math.cos(a.lat * r) *
        Math.cos(b.lat * r) *
        Math.sin(((a.lng - b.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function load(s: State, user: string) {
  return sum(s.claims, (c) =>
    active(c) && c.user === user
      ? weights[s.lots.find((l) => l.id === c.lot)!.item] * c.qty
      : 0,
  );
}
export function mode(s: State, user: string) {
  return s.profiles.find((p) => p.id === user)?.vehicle ?? "Car";
}
export function matches(s: State, user: string, redirect?: Claim) {
  const room = vehicles[mode(s, user)] - load(s, user);
  return s.lots
    .flatMap((l) => {
      if (!clean(l) || (redirect && redirect.lot !== l.id)) return [];
      const qty = redirect ? redirect.surplus : stock(s, l).left;
      if (!qty || (!redirect && qty * weights[l.item] > room)) return [];
      return s.needs.flatMap((n) => {
        const gap = demand(s, n).gap;
        if (
          n.id === redirect?.need ||
          gap < 1 ||
          (!redirect && gap < qty) ||
          l.item !== n.item ||
          (n.size !== "Any" && l.size !== n.size) ||
          l.warmth < Math.max(n.warmth, (s.low ?? 20) <= 4 ? 4 : 1)
        )
          return [];
        const km = distance(site(s, l.site), site(s, n.site));
        const score =
          urgency.indexOf(n.priority) * 100 +
          ((s.low ?? 20) <= 6 ? l.warmth * 3 : 0) +
          (10 * Math.min(qty, gap)) / gap -
          km;
        return [{ l, n, qty: Math.min(qty, gap), km, score }];
      });
    })
    .sort((a, b) => b.score - a.score || a.n.id.localeCompare(b.n.id));
}
export function audit(s: State) {
  const errors: string[] = [];
  const check = (i: number, id: string, ok: boolean) => {
    if (!ok) errors.push("I-" + i + " · " + id);
  };
  for (const x of [...s.lots, ...s.needs, ...s.claims])
    check(1, x.id, Number.isSafeInteger(x.qty) && x.qty >= 0);
  for (const l of s.lots) {
    const a = stock(s, l);
    check(
      2,
      l.id,
      a.left >= 0 && a.left + a.reserved + a.moving + a.delivered === l.qty,
    );
    check(
      3,
      l.id,
      a.incoming ===
        sum(s.claims, (c) => (c.lot === l.id && active(c) ? c.qty : 0)) &&
        (!a.incoming || clean(l)),
    );
  }
  for (const n of s.needs) {
    const a = demand(s, n);
    check(
      4,
      n.id,
      a.used ===
        sum(s.claims, (c) =>
          c.need === n.id && (active(c) || c.status === "Delivered")
            ? c.qty
            : 0,
        ),
    );
    check(
      5,
      n.id,
      a.extra === sum(s.claims, (c) => (c.need === n.id ? c.surplus : 0)),
    );
  }
  for (const c of s.claims) {
    const l = s.lots.find((x) => x.id === c.lot),
      n = s.needs.find((x) => x.id === c.need);
    check(
      5,
      c.id,
      c.surplus >= 0 &&
        c.surplus <= c.qty &&
        s.claims.filter((x) => x.id === c.id).length === 1,
    );
    check(
      6,
      c.id,
      !!l &&
        !!n &&
        [c, l, n, site(s, l.site), site(s, n.site)].every(
          (x) => x?.scope === s.scope,
        ),
    );
  }
  return errors;
}
