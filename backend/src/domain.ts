import { randomInt, randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import {
  type Person,
  type State,
  type Need,
  type Claim,
  conditions,
  sizes,
  weights,
  vehicles,
  urgency,
  matches,
  active,
  demand,
  audit,
  stock,
  site,
  load,
  distance,
} from "../../packages/shared";
export const id = () => randomUUID().slice(0, 8).toUpperCase();
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export class Problem extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
function requireThat(
  ok: unknown,
  message = "This record changed. Refresh and try again.",
  status = 409,
): asserts ok {
  if (!ok) throw new Problem(message, status);
}
export function seed(scope: string, demo = true): State {
  const s: State = {
    scope,
    version: 0,
    sites: [],
    lots: [],
    needs: [],
    claims: [],
    profiles: [],
    events: [],
  };
  if (!demo) return s;
  s.low = 5;
  const places: [string, string, number, number][] = [
    ["Hauz Khas Hub", "Hauz Khas", 28.549, 77.201],
    ["Lajpat Donation Desk", "Lajpat Nagar", 28.569, 77.243],
    ["Green Park Depot", "Green Park", 28.56, 77.211],
    ["Asha Night Shelter", "Saket", 28.524, 77.216],
    ["Udaan House", "Kalkaji", 28.544, 77.256],
    ["Seva Centre", "Jor Bagh", 28.586, 77.217],
    ["Savera Home", "Malviya Nagar", 28.534, 77.19],
  ];
  places.forEach(([name, ward, lat, lng], i) =>
    s.sites.push({
      id: String(i),
      name,
      ward,
      lat,
      lng,
      scope,
      kind: i < 3 ? "point" : "shelter",
    }),
  );
  for (let i = 0; i < 12; i++) {
    const item = (
      [
        "Blanket",
        "Jacket",
        "Sweater",
        "Blanket",
        "Sleeping bag",
        "Socks",
      ] as const
    )[i % 6];
    s.lots.push({
      scope,
      id:
        ["HK", "LP", "GP"][i % 3] +
        "-" +
        item.slice(0, 2).toUpperCase() +
        "-" +
        String(i + 1).padStart(2, "0"),
      item,
      site: String(i % 3),
      size: "Any",
      warmth: 5,
      condition: i === 11 ? "Needs wash" : "Good",
      qty: [10, 8, 12, 10, 6, 20][i % 6],
    });
    if (i < 6)
      s.needs.push({
        id: "N" + i,
        scope,
        site: String(3 + (i % 4)),
        qty: [20, 24, 36, 30, 12, 40][i],
        item,
        size: "Any",
        warmth: 3,
        priority: ["Critical", "High", "Normal"][i % 3],
        open: true,
        hash: hash("N" + i + "2468"),
      });
  }
  for (const i of [1, 2, 4])
    s.claims.push({
      scope,
      id: id(),
      user: ["", "Mira", "Dev", "", "Ria"][i],
      lot: s.lots[i].id,
      need: "N" + i,
      qty: s.lots[i].qty,
      surplus: 0,
      status: i === 1 ? "En route" : i === 2 ? "Reserved" : "Delivered",
      created: Date.now() - 900000,
      expires: Date.now() + 3600000,
      done: i === 4 ? Date.now() : undefined,
    });
  return s;
}
const input = z.object({
  op: z.enum([
    "site",
    "intake",
    "wash",
    "need",
    "edit",
    "rotate",
    "shift",
    "claim",
    "pickup",
    "transit",
    "deliver",
    "release",
    "extend",
    "reroute",
    "ack",
    "expire",
    "weather",
  ]),
  version: z.number().int(),
  site: z.string().default(""),
  lot: z.string().default(""),
  need: z.string().default(""),
  claim: z.string().default(""),
  qty: z.coerce.number().int().min(0).max(10000).default(0),
  bundle: z.coerce.number().int().positive().default(10000),
  item: z
    .enum(Object.keys(weights) as [keyof typeof weights])
    .default("Blanket"),
  size: z.enum(sizes).default("Any"),
  warmth: z.coerce.number().int().min(1).max(5).default(3),
  condition: z.enum(conditions).default("Good"),
  priority: z.enum(urgency).default("Normal"),
  open: z.boolean().default(true),
  vehicle: z
    .enum(Object.keys(vehicles) as [keyof typeof vehicles])
    .default("Car"),
  reason: z.enum(["Missing", "Damp", "Damaged"]).default("Missing"),
  pin: z.string().max(4).default(""),
  name: z.string().trim().max(70).default(""),
  ward: z.string().trim().max(60).default(""),
  kind: z.enum(["point", "shelter"]).default("point"),
  lat: z.coerce.number().min(-90).max(90).default(0),
  lng: z.coerce.number().min(-180).max(180).default(0),
  photo: z.string().max(250).optional(),
  low: z.number().optional(),
});
function allocate(s: State, now: number) {
  for (const n of s.needs) {
    let extra = demand(s, n).extra;
    const km = (c: Claim) =>
      distance(
        site(s, s.lots.find((l) => l.id === c.lot)!.site),
        site(s, n.site),
      );
    const ordered = s.claims
      .filter((c) => c.need === n.id && active(c))
      .sort(
        (a, b) =>
          Number(b.status === "Reserved") - Number(a.status === "Reserved") ||
          km(b) - km(a) ||
          b.created - a.created,
      );
    for (const c of ordered) {
      const q = Math.min(c.qty, extra);
      if (q !== c.surplus) {
        c.alert = q ? now : undefined;
        c.ack = false;
      }
      c.surplus = q;
      extra -= q;
    }
  }
}
export function change(
  original: State,
  p: Person,
  raw: unknown,
  now = Date.now(),
) {
  const parsed = input.safeParse(raw);
  requireThat(parsed.success, "Invalid form values", 422);
  const b = parsed.data,
    s = structuredClone(original),
    scope = s.scope,
    user = p.id;
  requireThat(scope === p.scope, "Outside your organization", 403);
  requireThat(
    b.version === s.version,
    "Board changed. Review current quantities and try again.",
  );
  const admin = ["admin", "coordinator"].includes(p.role);
  const allow = (role: string, where?: string) =>
    requireThat(
      admin || (p.role === role && (!where || p.site === where)),
      "This action requires a different role or site.",
      403,
    );
  const gear = {
    item: b.item,
    size: b.size,
    warmth: b.warmth,
    scope,
    site: b.site,
    qty: b.qty,
  };
  let detail: string = b.op,
    pin: string | undefined,
    error: string | undefined;
  function rotate(n: Need) {
    pin = String(randomInt(1000, 10000));
    n.hash = hash(n.id + pin);
    n.lock = n.attempts = 0;
  }
  const loc = site(s, b.site);
  switch (b.op) {
    case "site":
      requireThat(
        admin && b.name && b.ward,
        "Coordinator and site details required",
        403,
      );
      s.sites.push({
        scope,
        id: id(),
        name: b.name,
        ward: b.ward,
        kind: b.kind,
        lat: b.lat,
        lng: b.lng,
      });
      detail += " · " + b.name;
      break;
    case "intake": {
      allow("point_manager", b.site);
      requireThat(
        loc?.kind === "point" && b.qty > 0 && Math.ceil(b.qty / b.bundle) <= 60,
        "Enter a valid point and 1–60 bundles",
        422,
      );
      const batch = id();
      for (let q = b.qty, i = 1; q > 0; q -= b.bundle, i++)
        s.lots.unshift({
          ...gear,
          id: loc.name.slice(0, 2).toUpperCase() + "-" + batch + "-" + i,
          qty: Math.min(q, b.bundle),
          condition: b.condition,
          photo: b.photo,
        });
      detail +=
        " · " + batch + " · " + b.qty + " " + b.item + " · " + b.condition;
      break;
    }
    case "wash": {
      const l = s.lots.find((x) => x.id === b.lot);
      requireThat(l?.condition === "Needs wash");
      allow("point_manager", l.site);
      l.condition = "Good";
      detail += " · " + l.id;
      break;
    }
    case "need": {
      allow("shelter_staff", b.site);
      requireThat(loc?.kind === "shelter" && b.qty > 0);
      const n = { ...gear, id: id(), open: true, priority: b.priority };
      rotate(n);
      s.needs.unshift(n);
      detail += " · " + n.id + " · " + n.qty + " " + n.item;
      break;
    }
    case "edit":
    case "rotate": {
      const n = s.needs.find((x) => x.id === b.need);
      requireThat(n);
      allow("shelter_staff", n.site);
      if (b.op === "rotate") rotate(n);
      else Object.assign(n, { qty: b.qty, open: b.open, priority: b.priority });
      detail +=
        " · " +
        n.id +
        " · " +
        n.qty +
        " " +
        n.item +
        (n.open ? "" : " · paused");
      break;
    }
    case "shift":
      allow("volunteer");
      requireThat(
        vehicles[b.vehicle] >= load(s, user),
        "Existing load exceeds capacity",
      );
      s.profiles = s.profiles
        .filter((x) => x.id !== user)
        .concat({ id: user, vehicle: b.vehicle });
      detail += " · " + b.vehicle;
      break;
    case "claim": {
      allow("volunteer");
      requireThat(
        s.claims.filter((c) => c.user === user && c.status === "Reserved")
          .length < 3,
        "Three pickup limit reached",
      );
      const m = matches(s, user).find(
        (x) => x.l.id === b.lot && x.n.id === b.need,
      );
      requireThat(m, "Bundle unavailable, request changed or vehicle full.");
      const c: Claim = {
        scope,
        user,
        id: id(),
        lot: b.lot,
        need: b.need,
        qty: m.qty,
        status: "Reserved",
        surplus: 0,
        created: now,
        expires: now + (m.n.priority === "Critical" ? 45 : 90) * 60000,
      };
      s.claims.unshift(c);
      detail += " · " + c.id + " · " + b.lot + " → " + b.need;
      break;
    }
    case "weather":
      requireThat(p.role === "system");
      s.low = b.low;
      break;
    case "expire":
      requireThat(p.role === "system");
      for (const c of s.claims)
        if (c.status === "Reserved" && c.expires <= now) {
          c.status = "Expired";
          c.surplus = 0;
          detail += " · " + c.id;
        }
      break;
    default: {
      const c = s.claims.find((x) => x.id === b.claim);
      requireThat(c && active(c));
      requireThat(
        admin || (p.role === "volunteer" && c.user === user),
        "This is another volunteer’s run.",
        403,
      );
      const l = s.lots.find((x) => x.id === c.lot)!,
        n = s.needs.find((x) => x.id === c.need)!;
      detail += " · " + c.id + " · " + l.id;
      requireThat(
        c.status !== "Reserved" || c.expires > now,
        "Reservation expired",
      );
      switch (b.op) {
        case "extend":
          requireThat(c.status === "Reserved" && !c.extended);
          c.extended = true;
          c.expires += 1800000;
          break;
        case "release":
          c.status = "Released";
          c.surplus = 0;
          break;
        case "pickup": {
          requireThat(
            c.status === "Reserved" &&
              b.qty > 0 &&
              b.qty <= c.qty &&
              !c.surplus,
            "Resolve any surplus and check pickup count.",
          );
          const diff = c.qty - b.qty;
          if (diff) {
            detail += " · " + l.qty + " → " + (l.qty - diff) + " · " + b.reason;
            l.qty -= diff;
            c.qty = b.qty;
            if (b.reason !== "Missing")
              s.lots.push({
                ...l,
                id: l.id + "-" + id(),
                qty: diff,
                condition: b.reason === "Damp" ? "Needs wash" : "Damaged",
              });
          }
          c.status = "Collected";
          break;
        }
        case "transit":
          requireThat(c.status === "Collected" && !c.surplus);
          c.status = "En route";
          break;
        case "ack":
          requireThat(c.surplus);
          c.ack = true;
          break;
        case "reroute": {
          const m = matches(s, user, c).find((x) => x.n.id === b.need);
          requireThat(m, "Alternative no longer available");
          if (m.qty === c.qty) c.need = b.need;
          else {
            c.qty -= m.qty;
            s.claims.push({
              ...c,
              id: id(),
              qty: m.qty,
              need: b.need,
              surplus: 0,
              alert: undefined,
              ack: false,
            });
          }
          detail += " · " + m.qty + " → " + b.need;
          break;
        }
        case "deliver":
          requireThat(
            c.status === "En route" && n.open && !c.surplus,
            "Review updated shelter needs first",
          );
          requireThat(
            (n.lock ?? 0) <= now,
            "Too many attempts. Wait five minutes.",
            429,
          );
          if (hash(n.id + b.pin) !== n.hash) {
            n.attempts = (n.attempts ?? 0) + 1;
            if (n.attempts >= 5) {
              n.lock = now + 300000;
              n.attempts = 0;
            }
            error = "Incorrect shelter PIN";
            detail = "Failed handover · " + c.id;
          } else {
            n.attempts = 0;
            c.status = "Delivered";
            c.done = now;
            c.photo = b.photo;
          }
      }
    }
  }
  allocate(s, now);
  const errors = audit(s);
  requireThat(!errors.length, errors.join(", "), 500);
  s.version++;
  s.events.unshift({ id: id(), time: now, user, detail });
  return { s, pin, error };
}
export function view(s: State, p: Person) {
  return {
    ...s,
    needs: s.needs.map(({ hash, attempts, lock, ...n }) => n),
    events: ["admin", "coordinator"].includes(p.role) ? s.events : [],
  };
}
