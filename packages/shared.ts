import {
  evaluateMatchWeather,
  resolveShelterMinTemp,
} from "./weather-policy.ts";
import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "./weather-types.ts";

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
export const urgency = ["Normal", "High", "Critical"] as const;
export const priorityModes = ["Auto", ...urgency] as const;
export type PriorityLevel = (typeof urgency)[number];
export type PriorityMode = (typeof priorityModes)[number];
export const sizes = ["Any", "S", "M", "L", "XL", "Child"] as const;
export const conditions = ["New", "Good", "Needs wash", "Damaged"] as const;
export const roles = [
  "admin",
  "coordinator",
  "point_manager",
  "shelter_staff",
  "volunteer",
] as const;
export const roleRank: Record<Role, number> = {
  volunteer: 1,
  shelter_staff: 2,
  point_manager: 2,
  coordinator: 3,
  admin: 4,
};
export const siteStatuses = ["active", "inactive", "archived"] as const;
export const lotStatuses = ["active", "archived"] as const;
export const needStatuses = ["open", "paused", "cancelled"] as const;
export const accountStatuses = [
  "invited",
  "active",
  "suspended",
  "revoked",
] as const;
export const inviteStatuses = [
  "pending",
  "approved",
  "accepted",
  "rejected",
  "revoked",
  "expired",
] as const;

export type ItemType = keyof typeof weights;
export type Vehicle = keyof typeof vehicles;
export type Role = (typeof roles)[number];
export type PrincipalRole = Role | "system";
export type SiteStatus = (typeof siteStatuses)[number];
export type LotStatus = (typeof lotStatuses)[number];
export type NeedStatus = (typeof needStatuses)[number];
export type AccountStatus = (typeof accountStatuses)[number];
export type InviteStatus = (typeof inviteStatuses)[number];
export type AuditCategory = "ops" | "security";

export type Person = {
  id: string;
  role: PrincipalRole;
  scope: string;
  site?: string;
  siteIds?: string[];
  status?: AccountStatus;
  displayName?: string;
  email?: string;
};

export type HistoryEntry = {
  time: number;
  user: string;
  action: string;
  reason?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};

type Row = { id: string; scope: string };

export type Site = Row & {
  name: string;
  lat: number;
  lng: number;
  ward: string;
  kind: "point" | "shelter";
  status?: SiteStatus;
  address?: string;
  contact?: string;
  occupancy?: number;
  history?: HistoryEntry[];
};

type Gear = Row & {
  site: string;
  item: ItemType;
  size: string;
  warmth: number;
  qty: number;
};

export type StockSummary = {
  reserved: number;
  moving: number;
  delivered: number;
  incoming: number;
  used: number;
  left: number;
};

export type DemandSummary = {
  reserved: number;
  moving: number;
  delivered: number;
  incoming: number;
  used: number;
  gap: number;
  extra: number;
};

export type Lot = Gear & {
  condition: string;
  photo?: string;
  status?: LotStatus;
  source?: string;
  notes?: string;
  history?: HistoryEntry[];
  _stock?: StockSummary;
};

export type Need = Gear & {
  priority: string;
  open: boolean;
  status?: NeedStatus;
  notes?: string;
  hash?: string;
  attempts?: number;
  lock?: number;
  history?: HistoryEntry[];
  _demand?: DemandSummary;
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

export type Profile = {
  id: string;
  vehicle: Vehicle;
  displayName?: string;
  phone?: string;
  notes?: string;
  updatedAt?: number;
};

export type UserRecord = Row & {
  email: string;
  displayName: string;
  phone?: string;
  role: Role;
  siteIds: string[];
  status: AccountStatus;
  createdAt: number;
  updatedAt: number;
  createdBy?: string;
  history: HistoryEntry[];
};

export type Invitation = Row & {
  email: string;
  displayName: string;
  role: Role;
  siteIds: string[];
  status: InviteStatus;
  tokenHash?: string;
  createdAt: number;
  expiresAt: number;
  createdBy: string;
  decidedBy?: string;
  decidedAt?: number;
  acceptedBy?: string;
  acceptedAt?: number;
  note?: string;
  history?: HistoryEntry[];
};

export type PhotoRecord = Row & {
  key: string;
  kind: "lot" | "delivery";
  site: string;
  owner: string;
  lot?: string;
  claim?: string;
  created: number;
};

export type AuditEvent = {
  id: string;
  time: number;
  user: string;
  detail: string;
  category?: AuditCategory;
  op?: string;
  resource?: string;
  reason?: string;
};

export type State = {
  scope: string;
  version: number;
  sites: Site[];
  lots: Lot[];
  needs: Need[];
  claims: Claim[];
  profiles: Profile[];
  users: UserRecord[];
  invitations: Invitation[];
  photos: PhotoRecord[];
  events: AuditEvent[];
  low?: number;
};

export type MatchResult = {
  l: Lot;
  n: Need;
  qty: number;
  km: number;
  score: number;
  weatherExplanation?: string;
  weatherTempC?: number | null;
};

export const userSiteIds = (p: Person): string[] => {
  if (Array.isArray(p.siteIds)) return p.siteIds;
  return p.site ? [p.site] : [];
};

export const isActiveSite = (s?: Site) =>
  !!s && (s.status ?? "active") === "active";

export const isActiveLot = (l: Lot) => (l.status ?? "active") === "active";

export const needState = (n: Need): NeedStatus =>
  n.status ?? (n.open ? "open" : "paused");

export const isOpenNeed = (n: Need) => n.open && needState(n) === "open";

export function normalizeState(raw: Partial<State> & { scope: string }): State {
  const isRow = <T>(x: unknown): x is T => !!x && typeof x === "object";
  const sites = (Array.isArray(raw.sites) ? raw.sites : [])
    .filter(isRow<Site>)
    .map((x) => ({
      ...x,
      status: x.status ?? "active",
      history: Array.isArray(x.history) ? x.history : [],
    }));
  const lots = (Array.isArray(raw.lots) ? raw.lots : [])
    .filter(isRow<Lot>)
    .map((x) => {
      const { _stock: _ignoredStock, ...rest } = x;
      return {
        ...rest,
        status: x.status ?? "active",
        history: Array.isArray(x.history) ? x.history : [],
      };
    });
  const needs = (Array.isArray(raw.needs) ? raw.needs : [])
    .filter(isRow<Need>)
    .map((x) => {
      const { _demand: _ignoredDemand, ...rest } = x;
      const status = x.status ?? (x.open ? "open" : "paused");
      return {
        ...rest,
        status,
        open: status === "open",
        history: Array.isArray(x.history) ? x.history : [],
      };
    });
  return {
    scope: raw.scope,
    version: raw.version ?? 0,
    low: raw.low,
    sites,
    lots,
    needs,
    claims: (Array.isArray(raw.claims) ? raw.claims : []).filter(isRow<Claim>),
    profiles: (Array.isArray(raw.profiles) ? raw.profiles : []).filter(
      isRow<Profile>,
    ),
    users: (Array.isArray(raw.users) ? raw.users : [])
      .filter(isRow<UserRecord>)
      .map((u) => ({
        ...u,
        siteIds: Array.isArray(u.siteIds) ? u.siteIds : [],
        history: Array.isArray(u.history) ? u.history : [],
      })),
    invitations: (Array.isArray(raw.invitations) ? raw.invitations : [])
      .filter(isRow<Invitation>)
      .map((inv) => ({
        ...inv,
        siteIds: Array.isArray(inv.siteIds) ? inv.siteIds : [],
        history: Array.isArray(inv.history) ? inv.history : [],
      })),
    photos: (Array.isArray(raw.photos) ? raw.photos : []).filter(
      isRow<PhotoRecord>,
    ),
    events: (Array.isArray(raw.events) ? raw.events : [])
      .filter(isRow<AuditEvent>)
      .map((e) => ({
        ...e,
        category: e.category ?? "ops",
      })),
  };
}

export const sum = <T>(a: T[], fn: (t: T) => number) =>
  a.reduce((s, x) => s + fn(x), 0);

export const active = (c: Claim) =>
  ["Reserved", "Collected", "En route"].includes(c.status);

export const clean = (l: Lot) =>
  isActiveLot(l) && ["New", "Good"].includes(l.condition);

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

export function stock(s: State, l: Lot): StockSummary {
  if (l._stock) return l._stock;
  const x = counts(s.claims.filter((c) => c.lot === l.id));
  return { ...x, left: l.qty - x.used };
}

export function demand(s: State, n: Need): DemandSummary {
  if (n._demand) return n._demand;
  const x = counts(s.claims.filter((c) => c.need === n.id));
  const open = isOpenNeed(n);
  return {
    ...x,
    gap: open ? Math.max(0, n.qty - x.used) : 0,
    extra: Math.max(0, x.incoming - (open ? Math.max(0, n.qty - x.delivered) : 0)),
  };
}

export function site(s: State, id: string) {
  return s.sites.find((x) => x.id === id)!;
}

function validCoords(s: Site | undefined): s is Site {
  return (
    !!s &&
    typeof s.lat === "number" &&
    typeof s.lng === "number" &&
    Number.isFinite(s.lat) &&
    Number.isFinite(s.lng) &&
    s.lat >= -90 &&
    s.lat <= 90 &&
    s.lng >= -180 &&
    s.lng <= 180
  );
}

export function distance(a: Site, b: Site) {
  if (!validCoords(a) || !validCoords(b)) return Infinity;
  const r = Math.PI / 180,
    h =
      Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
      Math.cos(a.lat * r) *
        Math.cos(b.lat * r) *
        Math.sin(((a.lng - b.lng) * r) / 2) ** 2;
  const km = 12742 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
  return Number.isFinite(km) ? km : Infinity;
}

export function load(s: State, user: string) {
  return sum(s.claims, (c) => {
    if (!active(c) || c.user !== user) return 0;
    const lot = s.lots.find((l) => l.id === c.lot);
    return lot ? weights[lot.item] * c.qty : 0;
  });
}

export function mode(s: State, user: string): Vehicle {
  return s.profiles.find((p) => p.id === user)?.vehicle ?? "Car";
}

export function resolveNeedPriority(
  priority: string | undefined,
  siteWeather?: ShelterWeatherRecord,
  legacyGlobalLow?: number,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
): PriorityLevel {
  if (priority === "Critical" || priority === "High" || priority === "Normal") {
    return priority;
  }
  const thermal = resolveShelterMinTemp(siteWeather, legacyGlobalLow);
  if (thermal.minTempC === null) return "Normal";
  if (thermal.minTempC <= config.coldThresholds.criticalMinC) return "Critical";
  if (thermal.minTempC <= config.coldThresholds.highMinC) return "High";
  return "Normal";
}

export function effectiveNeedPriority(
  s: Pick<State, "low">,
  n: Pick<Need, "priority" | "site">,
  weatherMap?: Record<string, ShelterWeatherRecord>,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
): PriorityLevel {
  return resolveNeedPriority(n.priority, weatherMap?.[n.site], s.low, config);
}

export function matches(
  s: State,
  user: string,
  redirect?: Claim,
  weatherMap?: Record<string, ShelterWeatherRecord>,
  weatherConfig?: WeatherConfig,
): MatchResult[] {
  const room = vehicles[mode(s, user)] - load(s, user);
  return s.lots
    .flatMap((l) => {
      if (!clean(l) || (redirect && redirect.lot !== l.id)) return [];
      const fromSite = site(s, l.site);
      if (!redirect && !isActiveSite(fromSite)) return [];
      const qty = redirect ? redirect.surplus : stock(s, l).left;
      if (qty < 1 || (!redirect && qty * weights[l.item] > room)) return [];
      return s.needs.flatMap((n) => {
        const toSite = site(s, n.site);
        if (!isActiveSite(toSite) || !isOpenNeed(n)) return [];
        const gap = demand(s, n).gap;
        const wx = evaluateMatchWeather(
          l.warmth,
          n.warmth,
          !!redirect,
          weatherMap?.[n.site],
          s.low,
          weatherConfig,
          l.item,
        );
        if (
          n.id === redirect?.need ||
          gap < 1 ||
          (!redirect && gap < qty) ||
          l.item !== n.item ||
          (n.size !== "Any" && l.size !== n.size) ||
          !wx.eligible
        )
          return [];
        const km = distance(fromSite, toSite);
        const distancePenalty = Number.isFinite(km) ? km : 1e6;
        const resolvedPriority = resolveNeedPriority(
          n.priority,
          weatherMap?.[n.site],
          s.low,
          weatherConfig,
        );
        const score =
          urgency.indexOf(resolvedPriority) * 100 +
          wx.scoreBoost +
          (10 * Math.min(qty, gap)) / gap -
          distancePenalty;
        return [
          {
            l,
            n,
            qty: Math.min(qty, gap),
            km,
            score,
            weatherExplanation: wx.explanation,
            weatherTempC: wx.minTempC,
          },
        ];
      });
    })
    .sort((a, b) =>
      a.score === b.score ? a.n.id.localeCompare(b.n.id) : b.score - a.score,
    );
}

export function audit(s: State) {
  const errors: string[] = [];
  const check = (i: number, id: string, ok: boolean) => {
    if (!ok) errors.push("I-" + i + " · " + id);
  };
  for (const x of [...s.lots, ...s.needs, ...s.claims])
    check(1, x.id, Number.isSafeInteger(x.qty) && x.qty >= 0);
  for (const l of s.lots) {
    const a = counts(s.claims.filter((c) => c.lot === l.id));
    const left = l.qty - a.used;
    check(
      2,
      l.id,
      left >= 0 && left + a.reserved + a.moving + a.delivered === l.qty,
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
    const a = counts(s.claims.filter((c) => c.need === n.id));
    const open = isOpenNeed(n);
    const extra = Math.max(
      0,
      a.incoming - (open ? Math.max(0, n.qty - a.delivered) : 0),
    );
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
      extra === sum(s.claims, (c) => (c.need === n.id ? c.surplus : 0)),
    );
  }
  const claimIdCounts = new Map<string, number>();
  for (const c of s.claims) {
    claimIdCounts.set(c.id, (claimIdCounts.get(c.id) ?? 0) + 1);
  }
  for (const c of s.claims) {
    const l = s.lots.find((x) => x.id === c.lot),
      n = s.needs.find((x) => x.id === c.need);
    check(
      5,
      c.id,
      c.surplus >= 0 &&
        c.surplus <= c.qty &&
        claimIdCounts.get(c.id) === 1,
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
