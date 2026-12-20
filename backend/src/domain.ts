import {
  randomBytes,
  randomInt,
  randomUUID,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import type {
  ShelterWeatherRecord,
  WeatherConfig,
} from "../../packages/weather-types.ts";
import {
  type Person,
  type State,
  type Site,
  type Need,
  type Claim,
  type Profile,
  type UserRecord,
  type Invitation,
  type HistoryEntry,
  type AuditCategory,
  type Role,
  type SiteStatus,
  type NeedStatus,
  type InviteStatus,
  conditions,
  sizes,
  weights,
  vehicles,
  urgency,
  priorityModes,
  roles,
  siteStatuses,
  needStatuses,
  matches,
  active,
  demand,
  audit,
  stock,
  site,
  load,
  distance,
  userSiteIds,
  isActiveSite,
  isActiveLot,
  needState,
  isOpenNeed,
  normalizeState,
  resolveNeedPriority,
} from "../../packages/shared.ts";

export const id = () => randomUUID().slice(0, 8).toUpperCase();
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export function safeEqualHex(a: string, b: string | undefined): boolean {
  if (typeof b !== "string" || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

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

const isAdminRole = (role: Person["role"]) => role === "admin";
const isAdminOrCoord = (role: Person["role"]) =>
  role === "admin" || role === "coordinator";
const isPrivilegedRole = (role: Role) =>
  role === "admin" || role === "coordinator";

const usernamePattern = /^[a-zA-Z0-9._-]{3,32}$/;
const RESERVED_USERNAMES = new Set(["guest_demo"]);
const isReservedUsername = (name: string) => {
  const lower = name.trim().toLowerCase();
  return RESERVED_USERNAMES.has(lower) || lower.startsWith("demo_");
};
const emailSchema = z.email();

function pushHistory(target: { history?: HistoryEntry[] }, entry: HistoryEntry) {
  if (!Array.isArray(target.history)) target.history = [];
  target.history.push(entry);
}

function countActiveAdmins(s: State) {
  return s.users.filter((u) => u.role === "admin" && u.status === "active")
    .length;
}

function hasActiveClaimsAtSite(s: State, siteId: string) {
  const lotIds = new Set(s.lots.filter((l) => l.site === siteId).map((l) => l.id));
  const needIds = new Set(
    s.needs.filter((n) => n.site === siteId).map((n) => n.id),
  );
  return s.claims.some(
    (c) => active(c) && (lotIds.has(c.lot) || needIds.has(c.need)),
  );
}

function validateSiteIdsForRole(
  s: State,
  role: Role,
  siteIds: string[],
): string[] {
  const unique = Array.from(new Set(siteIds));
  if (role === "point_manager" || role === "shelter_staff") {
    const expectedKind = role === "point_manager" ? "point" : "shelter";
    for (const sid of unique) {
      const st = s.sites.find((x) => x.id === sid);
      requireThat(
        st && st.kind === expectedKind,
        "Invalid site assignment for role " + role,
        422,
      );
    }
    return unique;
  }
  requireThat(
    unique.length === 0,
    "Role " + role + " cannot be assigned to specific sites.",
    422,
  );
  return [];
}

export function seed(scope: string, demo = true): State {
  if (!demo) {
    return normalizeState({ scope, version: 0 });
  }
  const now = Date.now();
  const sites: Site[] = [];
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
    sites.push({
      id: String(i),
      name,
      ward,
      lat,
      lng,
      scope,
      kind: i < 3 ? "point" : "shelter",
      status: "active",
      history: [],
    }),
  );

  const s = normalizeState({
    scope,
    version: 0,
    low: 5,
    sites,
    lots: [],
    needs: [],
    claims: [],
    profiles: [],
    users: [],
    invitations: [],
    photos: [],
    events: [],
  });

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
      status: "active",
      history: [],
    });
    if (i < 6) {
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
        status: "open",
        hash: hash("N" + i + "2468"),
        history: [],
      });
    }
  }

  for (const i of [1, 2, 4]) {
    s.claims.push({
      scope,
      id: id(),
      user: ["", "Mira", "Dev", "", "Ria"][i],
      lot: s.lots[i].id,
      need: "N" + i,
      qty: s.lots[i].qty,
      surplus: 0,
      status: i === 1 ? "En route" : i === 2 ? "Reserved" : "Delivered",
      created: now - 900000,
      expires: now + 3600000,
      done: i === 4 ? now : undefined,
    });
  }

  const demoUsers: Array<{
    id: string;
    role: Role;
    status: UserRecord["status"];
    siteIds: string[];
    email: string;
    displayName: string;
  }> = [
    {
      id: "Karthik",
      role: "admin",
      status: "active",
      siteIds: [],
      email: "karthik@blanketrun.local",
      displayName: "Karthik",
    },
    {
      id: "Ananya",
      role: "coordinator",
      status: "active",
      siteIds: [],
      email: "ananya@blanketrun.local",
      displayName: "Ananya",
    },
    {
      id: "Vikram",
      role: "point_manager",
      status: "active",
      siteIds: ["0", "2"],
      email: "vikram@blanketrun.local",
      displayName: "Vikram",
    },
    {
      id: "Meera",
      role: "shelter_staff",
      status: "active",
      siteIds: ["3", "6"],
      email: "meera@blanketrun.local",
      displayName: "Meera",
    },
    {
      id: "Dev",
      role: "volunteer",
      status: "active",
      siteIds: [],
      email: "dev@blanketrun.local",
      displayName: "Dev",
    },
    {
      id: "Mira",
      role: "volunteer",
      status: "active",
      siteIds: [],
      email: "mira@blanketrun.local",
      displayName: "Mira",
    },
    {
      id: "Ria",
      role: "volunteer",
      status: "active",
      siteIds: [],
      email: "ria@blanketrun.local",
      displayName: "Ria",
    },
    {
      id: "SuspendedUser",
      role: "volunteer",
      status: "suspended",
      siteIds: [],
      email: "suspended@blanketrun.local",
      displayName: "Suspended Demo",
    },
  ];
  for (const u of demoUsers) {
    s.users.push({
      scope,
      ...u,
      createdAt: now,
      updatedAt: now,
      history: [],
    });
  }

  for (const vid of ["Dev", "Mira", "Ria"]) {
    s.profiles.push({
      id: vid,
      vehicle: "Car",
      displayName: vid,
      updatedAt: now,
    });
  }

  return normalizeState(s);
}

const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number().finite().min(min).max(max).optional(),
  );

const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(min).max(max).optional(),
  );

const input = z.object({
  op: z.enum([
    "site",
    "site_update",
    "site_status",
    "intake",
    "lot_update",
    "wash",
    "lot_archive",
    "need",
    "edit",
    "need_status",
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
    "profile_update",
    "user_update",
    "user_role",
    "user_status",
    "invite_create",
    "invite_status",
  ]),
  version: z.number().int(),
  site: z.string().default(""),
  lot: z.string().default(""),
  need: z.string().default(""),
  claim: z.string().default(""),
  qty: optionalInt(0, 10000),
  bundle: z.coerce.number().int().positive().max(10000).default(10000),
  item: z
    .enum(Object.keys(weights) as [keyof typeof weights])
    .default("Blanket"),
  size: z.enum(sizes).optional(),
  warmth: optionalInt(1, 5),
  condition: z.enum(conditions).optional(),
  priority: z.enum(priorityModes).optional(),
  open: z.boolean().optional(),
  vehicle: z
    .enum(Object.keys(vehicles) as [keyof typeof vehicles])
    .default("Car"),
  reason: z.string().trim().max(300).optional(),
  pin: z.string().max(4).default(""),
  name: z.string().trim().max(70).optional(),
  ward: z.string().trim().max(60).optional(),
  kind: z.enum(["point", "shelter"]).optional(),
  lat: optionalNumber(-90, 90),
  lng: optionalNumber(-180, 180),
  photo: z.string().trim().max(250).optional(),
  photoId: z.string().trim().max(80).optional(),
  photoKey: z.string().trim().max(300).optional(),
  photoKind: z.enum(["lot", "delivery"]).optional(),
  low: z.number().optional(),
  status: z.string().trim().max(32).optional(),
  address: z.string().trim().max(200).optional(),
  contact: z.string().trim().max(120).optional(),
  occupancy: optionalInt(0, 100000),
  source: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  displayName: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().toLowerCase().max(160).optional(),
  userId: z.string().trim().max(80).optional(),
  role: z.enum(roles).optional(),
  siteIds: z.array(z.string().trim().min(1).max(80)).max(100).optional(),
  invitationId: z.string().trim().max(80).optional(),
  inviteAction: z.enum(["approve", "reject", "revoke"]).optional(),
  expiresInHours: optionalNumber(1, 168),
  requireApproval: z.boolean().optional(),
  maxCount: optionalInt(1, 45),
});

function allocate(s: State, now: number) {
  for (const n of s.needs) {
    let extra = demand(s, n).extra;
    const km = (c: Claim) => {
      const lot = s.lots.find((l) => l.id === c.lot);
      if (!lot) return 0;
      return distance(site(s, lot.site), site(s, n.site));
    };
    const ordered = s.claims
      .filter((c) => c.need === n.id && active(c))
      .sort(
        (a, b) =>
          Number(b.status === "Reserved") - Number(a.status === "Reserved") ||
          (km(a) === km(b) ? 0 : km(b) - km(a)) ||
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

export type ChangeResult = {
  s: State;
  pin?: string;
  inviteToken?: string;
  error?: string;
  targetUser?: UserRecord;
  invitation?: Invitation;
};

export function change(
  original: State,
  p: Person,
  raw: unknown,
  now = Date.now(),
  weatherOptions?: {
    weatherMap?: Record<string, ShelterWeatherRecord>;
    weatherConfig?: WeatherConfig;
  },
): ChangeResult {
  const parsed = input.safeParse(raw);
  requireThat(parsed.success, "Invalid form values", 422);
  const b = parsed.data;
  const s = normalizeState(structuredClone(original));
  const scope = s.scope;
  const user = p.id;
  requireThat(scope === p.scope, "Outside your organization", 403);
  requireThat(
    b.version === s.version,
    "Board changed. Review current quantities and try again.",
  );

  const privileged = isAdminOrCoord(p.role);
  const callerSites = userSiteIds(p);
  const allow = (role: Role, where?: string) =>
    requireThat(
      privileged || (p.role === role && (!where || callerSites.includes(where))),
      "This action requires a different role or site.",
      403,
    );

  let detail: string = b.op;
  let category: AuditCategory = "ops";
  let resource: string | undefined;
  let eventReason: string | undefined;
  let pin: string | undefined;
  let inviteToken: string | undefined;
  let error: string | undefined;
  let targetUser: UserRecord | undefined;
  let invitation: Invitation | undefined;

  function rotate(n: Need) {
    pin = String(randomInt(1000, 10000));
    n.hash = hash(n.id + pin);
    n.lock = n.attempts = 0;
  }

  function recordPhoto(
    photoRef: string,
    kind: "lot" | "delivery",
    siteId: string,
    extra: { lot?: string; claim?: string },
  ) {
    const pid = b.photoId || id();
    const existing = s.photos.find((x) => x.id === pid);
    if (existing) {
      requireThat(
        existing.owner === user && existing.site === siteId,
        "Photo ID already in use.",
        409,
      );
      return;
    }
    s.photos.push({
      scope,
      id: pid,
      key: b.photoKey || photoRef,
      kind,
      site: siteId,
      owner: user,
      lot: extra.lot,
      claim: extra.claim,
      created: now,
    });
  }

  const loc = s.sites.find((x) => x.id === b.site);

  switch (b.op) {
    case "site": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(
        b.name && b.ward,
        "Site name and ward are required.",
        422,
      );
      const siteId = id();
      const kind = b.kind ?? "point";
      const lat = b.lat ?? 0;
      const lng = b.lng ?? 0;
      s.sites.push({
        scope,
        id: siteId,
        name: b.name,
        ward: b.ward,
        kind,
        lat,
        lng,
        status: "active",
        address: b.address,
        contact: b.contact,
        ...(b.occupancy !== undefined ? { occupancy: b.occupancy } : {}),
        history: [
          {
            time: now,
            user,
            action: "site_create",
            after: {
              name: b.name,
              ward: b.ward,
              kind,
              lat,
              lng,
              status: "active",
              address: b.address,
              contact: b.contact,
              ...(b.occupancy !== undefined ? { occupancy: b.occupancy } : {}),
            },
          },
        ],
      });
      resource = siteId;
      detail += " · " + b.name;
      break;
    }
    case "site_update": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(loc, "Site not found.", 404);
      if (b.kind !== undefined && b.kind !== loc.kind) {
        const hasRefs =
          s.lots.some((l) => l.site === loc.id) ||
          s.needs.some((n) => n.site === loc.id);
        requireThat(
          !hasRefs,
          "Cannot change site kind while lots or needs exist.",
          409,
        );
      }
      if (b.name !== undefined) {
        requireThat(b.name.length > 0, "Site name cannot be empty.", 422);
      }
      if (b.ward !== undefined) {
        requireThat(b.ward.length > 0, "Ward cannot be empty.", 422);
      }
      const before = {
        name: loc.name,
        ward: loc.ward,
        kind: loc.kind,
        lat: loc.lat,
        lng: loc.lng,
        address: loc.address,
        contact: loc.contact,
        occupancy: loc.occupancy,
      };
      if (b.name !== undefined) loc.name = b.name;
      if (b.ward !== undefined) loc.ward = b.ward;
      if (b.kind !== undefined) loc.kind = b.kind;
      if (b.lat !== undefined) loc.lat = b.lat;
      if (b.lng !== undefined) loc.lng = b.lng;
      if (b.address !== undefined) loc.address = b.address;
      if (b.contact !== undefined) loc.contact = b.contact;
      if (b.occupancy !== undefined) loc.occupancy = b.occupancy;
      const after = {
        name: loc.name,
        ward: loc.ward,
        kind: loc.kind,
        lat: loc.lat,
        lng: loc.lng,
        address: loc.address,
        contact: loc.contact,
        occupancy: loc.occupancy,
      };
      pushHistory(loc, {
        time: now,
        user,
        action: "site_update",
        reason: b.reason,
        before,
        after,
      });
      resource = loc.id;
      eventReason = b.reason;
      detail += " · " + loc.id + " · " + loc.name;
      break;
    }
    case "site_status": {
      requireThat(loc, "Site not found.", 404);
      requireThat(
        b.status && (siteStatuses as readonly string[]).includes(b.status),
        "Invalid site status.",
        422,
      );
      const nextStatus = b.status as SiteStatus;
      const prevStatus: SiteStatus = loc.status ?? "active";
      if (nextStatus === "archived") {
        requireThat(
          isAdminRole(p.role),
          "Only an administrator can archive a site.",
          403,
        );
      } else if (prevStatus === "archived") {
        requireThat(
          isAdminRole(p.role),
          "Only an administrator can restore an archived site.",
          403,
        );
      } else {
        requireThat(
          privileged,
          "Coordinator or administrator role required.",
          403,
        );
      }
      if (nextStatus === "inactive" || nextStatus === "archived") {
        requireThat(
          !hasActiveClaimsAtSite(s, loc.id),
          "Cannot deactivate or archive a site with active claims.",
          409,
        );
      }
      loc.status = nextStatus;
      pushHistory(loc, {
        time: now,
        user,
        action: "site_status",
        reason: b.reason,
        before: { status: prevStatus },
        after: { status: nextStatus },
      });
      resource = loc.id;
      eventReason = b.reason;
      detail += " · " + loc.id + " · " + prevStatus + " -> " + nextStatus;
      break;
    }
    case "intake": {
      allow("point_manager", b.site);
      requireThat(loc, "Collection point not found.", 404);
      requireThat(isActiveSite(loc), "Site is not active.", 409);
      const qty = b.qty ?? 0;
      const bundle = b.bundle ?? 10000;
      requireThat(
        loc.kind === "point" && qty > 0 && Math.ceil(qty / bundle) <= 60,
        "Enter a valid point and 1-60 bundles",
        422,
      );
      const batch = id();
      const size = b.size ?? "Any";
      const warmth = b.warmth ?? 3;
      const condition = b.condition ?? "Good";
      const photo = b.photo || undefined;
      let firstLotId: string | undefined;
      for (let q = qty, i = 1; q > 0; q -= bundle, i++) {
        const lotId = loc.name.slice(0, 2).toUpperCase() + "-" + batch + "-" + i;
        if (!firstLotId) firstLotId = lotId;
        const lotQty = Math.min(q, bundle);
        s.lots.unshift({
          scope,
          site: b.site,
          item: b.item,
          size,
          warmth,
          id: lotId,
          qty: lotQty,
          condition,
          photo,
          status: "active",
          source: b.source,
          notes: b.notes,
          history: [
            {
              time: now,
              user,
              action: "intake",
              after: {
                qty: lotQty,
                item: b.item,
                size,
                warmth,
                condition,
                status: "active",
                source: b.source,
                notes: b.notes,
              },
            },
          ],
        });
      }
      if (photo) {
        recordPhoto(photo, "lot", b.site, { lot: firstLotId });
      }
      resource = firstLotId ?? batch;
      detail +=
        " · " + batch + " · " + qty + " " + b.item + " · " + condition;
      break;
    }
    case "lot_update": {
      const l = s.lots.find((x) => x.id === b.lot);
      requireThat(l, "Lot not found.", 404);
      allow("point_manager", l.site);
      requireThat(isActiveLot(l), "Archived lot cannot be updated.", 409);
      requireThat(
        b.reason && b.reason.length > 0,
        "A correction reason is required.",
        422,
      );
      const st = stock(s, l);
      const before = {
        qty: l.qty,
        condition: l.condition,
        size: l.size,
        warmth: l.warmth,
        source: l.source,
        notes: l.notes,
      };
      if (b.qty !== undefined) {
        requireThat(
          b.qty >= st.used,
          "Quantity cannot be less than allocated and delivered stock (" +
            st.used +
            ").",
          409,
        );
        l.qty = b.qty;
      }
      if (b.condition !== undefined) {
        if (st.incoming > 0) {
          requireThat(
            b.condition === "New" || b.condition === "Good",
            "Condition must remain clean while active claims exist.",
            409,
          );
        }
        l.condition = b.condition;
      }
      if (b.size !== undefined) {
        if (st.incoming > 0 && b.size !== l.size) {
          throw new Problem(
            "Size cannot be changed while active claims exist.",
            409,
          );
        }
        l.size = b.size;
      }
      if (b.warmth !== undefined) {
        if (st.incoming > 0 && b.warmth < l.warmth) {
          throw new Problem(
            "Warmth cannot be lowered while active claims exist.",
            409,
          );
        }
        l.warmth = b.warmth;
      }
      if (b.source !== undefined) l.source = b.source;
      if (b.notes !== undefined) l.notes = b.notes;
      const after = {
        qty: l.qty,
        condition: l.condition,
        size: l.size,
        warmth: l.warmth,
        source: l.source,
        notes: l.notes,
      };
      pushHistory(l, {
        time: now,
        user,
        action: "lot_update",
        reason: b.reason,
        before,
        after,
      });
      resource = l.id;
      eventReason = b.reason;
      detail += " · " + l.id + " · " + b.reason;
      break;
    }
    case "wash": {
      const l = s.lots.find((x) => x.id === b.lot);
      requireThat(l, "Lot not found.", 404);
      allow("point_manager", l.site);
      requireThat(isActiveLot(l), "Archived lot cannot be washed.", 409);
      requireThat(l.condition === "Needs wash", "Lot does not need washing.", 409);
      l.condition = "Good";
      pushHistory(l, {
        time: now,
        user,
        action: "wash",
        reason: b.reason,
        before: { condition: "Needs wash" },
        after: { condition: "Good" },
      });
      resource = l.id;
      eventReason = b.reason;
      detail += " · " + l.id;
      break;
    }
    case "lot_archive": {
      const l = s.lots.find((x) => x.id === b.lot);
      requireThat(l, "Lot not found.", 404);
      allow("point_manager", l.site);
      requireThat(isActiveLot(l), "Lot is already archived.", 409);
      requireThat(
        b.reason && b.reason.length > 0,
        "An archive reason is required.",
        422,
      );
      requireThat(
        stock(s, l).incoming === 0,
        "Cannot archive a lot with active claims.",
        409,
      );
      l.status = "archived";
      pushHistory(l, {
        time: now,
        user,
        action: "lot_archive",
        reason: b.reason,
        before: { status: "active" },
        after: { status: "archived" },
      });
      resource = l.id;
      eventReason = b.reason;
      detail += " · " + l.id + " · " + b.reason;
      break;
    }
    case "need": {
      allow("shelter_staff", b.site);
      requireThat(loc, "Shelter not found.", 404);
      requireThat(isActiveSite(loc), "Shelter is not active.", 409);
      const qty = b.qty ?? 0;
      requireThat(
        loc.kind === "shelter" && qty > 0,
        "Enter a valid shelter and positive quantity.",
        422,
      );
      const size = b.size ?? "Any";
      const warmth = b.warmth ?? 3;
      const priority = b.priority ?? "Normal";
      const n: Need = {
        scope,
        site: b.site,
        item: b.item,
        size,
        warmth,
        qty,
        id: id(),
        open: true,
        status: "open",
        priority,
        notes: b.notes,
        history: [
          {
            time: now,
            user,
            action: "need_create",
            after: {
              qty,
              item: b.item,
              size,
              warmth,
              priority,
              status: "open",
              open: true,
              notes: b.notes,
            },
          },
        ],
      };
      rotate(n);
      s.needs.unshift(n);
      resource = n.id;
      detail += " · " + n.id + " · " + n.qty + " " + n.item;
      break;
    }
    case "edit":
    case "rotate": {
      const n = s.needs.find((x) => x.id === b.need);
      requireThat(n, "Need not found.", 404);
      allow("shelter_staff", n.site);
      if (b.op === "rotate") {
        rotate(n);
        pushHistory(n, {
          time: now,
          user,
          action: "rotate_pin",
          reason: b.reason,
        });
        resource = n.id;
        eventReason = b.reason;
        detail += " · " + n.id + " · PIN rotated";
      } else {
        const prevStatus = needState(n);
        if (prevStatus === "cancelled") {
          if (b.open === true) {
            requireThat(
              privileged,
              "Only an admin or coordinator can reopen a cancelled need.",
              403,
            );
          } else {
            throw new Problem(
              "Cancelled needs cannot be edited unless reopened by an admin or coordinator.",
              409,
            );
          }
        }
        const before = {
          qty: n.qty,
          priority: n.priority,
          open: n.open,
          status: prevStatus,
          notes: n.notes,
        };
        if (b.qty !== undefined) n.qty = b.qty;
        if (b.priority !== undefined) n.priority = b.priority;
        if (b.open !== undefined) {
          n.open = b.open;
          n.status = b.open ? "open" : "paused";
        } else {
          n.status = prevStatus;
        }
        if (b.notes !== undefined) n.notes = b.notes;
        const after = {
          qty: n.qty,
          priority: n.priority,
          open: n.open,
          status: n.status,
          notes: n.notes,
        };
        pushHistory(n, {
          time: now,
          user,
          action: "edit",
          reason: b.reason,
          before,
          after,
        });
        resource = n.id;
        eventReason = b.reason;
        detail +=
          " · " +
          n.id +
          " · " +
          n.qty +
          " " +
          n.item +
          (n.open ? "" : " · " + n.status);
      }
      break;
    }
    case "need_status": {
      const n = s.needs.find((x) => x.id === b.need);
      requireThat(n, "Need not found.", 404);
      allow("shelter_staff", n.site);
      requireThat(
        b.status && (needStatuses as readonly string[]).includes(b.status),
        "Invalid need status.",
        422,
      );
      const nextStatus = b.status as NeedStatus;
      const prevStatus = needState(n);
      if (prevStatus === "cancelled" && nextStatus !== "cancelled") {
        requireThat(
          privileged,
          "Only an admin or coordinator can reopen a cancelled need.",
          403,
        );
      }
      if (nextStatus === "cancelled") {
        requireThat(
          b.reason && b.reason.length > 0,
          "A cancellation reason is required.",
          422,
        );
      }
      n.status = nextStatus;
      n.open = nextStatus === "open";
      pushHistory(n, {
        time: now,
        user,
        action: "need_status",
        reason: b.reason,
        before: { status: prevStatus, open: prevStatus === "open" },
        after: { status: nextStatus, open: n.open },
      });
      resource = n.id;
      eventReason = b.reason;
      detail += " · " + n.id + " · " + prevStatus + " -> " + nextStatus;
      break;
    }
    case "shift": {
      allow("volunteer");
      requireThat(
        vehicles[b.vehicle] >= load(s, user),
        "Existing load exceeds capacity",
      );
      const prevProfile = s.profiles.find((x) => x.id === user);
      const nextProfile: Profile = {
        ...prevProfile,
        id: user,
        vehicle: b.vehicle,
        updatedAt: now,
      };
      s.profiles = s.profiles.filter((x) => x.id !== user).concat(nextProfile);
      resource = user;
      detail += " · " + b.vehicle;
      break;
    }
    case "claim": {
      allow("volunteer");
      requireThat(
        s.claims.filter((c) => c.user === user && c.status === "Reserved")
          .length < 3,
        "Three pickup limit reached",
      );
      const m = matches(
        s,
        user,
        undefined,
        weatherOptions?.weatherMap,
        weatherOptions?.weatherConfig,
      ).find((x) => x.l.id === b.lot && x.n.id === b.need);
      requireThat(m, "Bundle unavailable, request changed or vehicle full.");
      const resolvedPriority = resolveNeedPriority(
        m.n.priority,
        weatherOptions?.weatherMap?.[m.n.site],
        s.low,
        weatherOptions?.weatherConfig,
      );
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
        expires: now + (resolvedPriority === "Critical" ? 45 : 90) * 60000,
      };
      s.claims.unshift(c);
      resource = c.id;
      detail += " · " + c.id + " · " + b.lot + " -> " + b.need;
      break;
    }
    case "profile_update": {
      requireThat(p.role !== "system", "System principal cannot update profile.", 403);
      requireThat(
        !b.userId || b.userId === user,
        "You can only update your own profile.",
        403,
      );
      if (b.displayName !== undefined) {
        requireThat(
          b.displayName.length > 0,
          "Display name cannot be empty.",
          422,
        );
      }
      const prevProfile = s.profiles.find((x) => x.id === user);
      const nextProfile: Profile = {
        id: user,
        vehicle: prevProfile?.vehicle ?? "Car",
        displayName:
          b.displayName !== undefined ? b.displayName : prevProfile?.displayName,
        phone: b.phone !== undefined ? b.phone : prevProfile?.phone,
        notes: b.notes !== undefined ? b.notes : prevProfile?.notes,
        updatedAt: now,
      };
      s.profiles = s.profiles.filter((x) => x.id !== user).concat(nextProfile);
      const u = s.users.find((x) => x.id === user);
      if (u) {
        const before = { displayName: u.displayName, phone: u.phone };
        if (b.displayName !== undefined) u.displayName = b.displayName;
        if (b.phone !== undefined) u.phone = b.phone;
        u.updatedAt = now;
        pushHistory(u, {
          time: now,
          user,
          action: "profile_update",
          before,
          after: { displayName: u.displayName, phone: u.phone },
        });
        targetUser = u;
      }
      resource = user;
      detail += " · " + user;
      break;
    }
    case "user_update": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(b.userId, "User ID is required.", 422);
      const u = s.users.find((x) => x.id === b.userId);
      requireThat(u, "User not found.", 404);
      if (!isAdminRole(p.role)) {
        requireThat(
          !isPrivilegedRole(u.role),
          "Coordinators cannot manage admin or coordinator accounts.",
          403,
        );
      }
      if (b.displayName !== undefined) {
        requireThat(
          b.displayName.length > 0,
          "Display name cannot be empty.",
          422,
        );
      }
      const before = {
        displayName: u.displayName,
        phone: u.phone,
        siteIds: [...u.siteIds],
      };
      if (b.displayName !== undefined) u.displayName = b.displayName;
      if (b.phone !== undefined) u.phone = b.phone;
      if (b.siteIds !== undefined) {
        u.siteIds = validateSiteIdsForRole(s, u.role, b.siteIds);
      }
      u.updatedAt = now;
      const after = {
        displayName: u.displayName,
        phone: u.phone,
        siteIds: [...u.siteIds],
      };
      pushHistory(u, {
        time: now,
        user,
        action: "user_update",
        reason: b.reason,
        before,
        after,
      });
      targetUser = u;
      category = "security";
      resource = u.id;
      eventReason = b.reason;
      detail += " · " + u.id;
      break;
    }
    case "user_role": {
      requireThat(
        isAdminRole(p.role),
        "Only an administrator can change user roles.",
        403,
      );
      requireThat(
        b.userId && b.role,
        "User ID and target role are required.",
        422,
      );
      const u = s.users.find((x) => x.id === b.userId);
      requireThat(u, "User not found.", 404);
      requireThat(u.id !== user, "You cannot change your own role.", 403);
      if (u.role === "admin" && u.status === "active" && b.role !== "admin") {
        requireThat(
          countActiveAdmins(s) > 1,
          "Cannot demote the last active administrator.",
          409,
        );
      }
      let nextSiteIds: string[];
      if (b.siteIds !== undefined) {
        nextSiteIds = validateSiteIdsForRole(s, b.role, b.siteIds);
      } else if (b.role === "point_manager" || b.role === "shelter_staff") {
        const expectedKind = b.role === "point_manager" ? "point" : "shelter";
        nextSiteIds = u.siteIds.filter((sid) =>
          s.sites.some((st) => st.id === sid && st.kind === expectedKind),
        );
      } else {
        nextSiteIds = [];
      }
      const before = { role: u.role, siteIds: [...u.siteIds] };
      u.role = b.role;
      u.siteIds = nextSiteIds;
      u.updatedAt = now;
      const after = { role: u.role, siteIds: [...u.siteIds] };
      pushHistory(u, {
        time: now,
        user,
        action: "user_role",
        reason: b.reason,
        before,
        after,
      });
      targetUser = u;
      category = "security";
      resource = u.id;
      eventReason = b.reason;
      detail += " · " + u.id + " · " + before.role + " -> " + u.role;
      break;
    }
    case "user_status": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(b.userId, "User ID is required.", 422);
      requireThat(
        b.status &&
          (b.status === "active" ||
            b.status === "suspended" ||
            b.status === "revoked"),
        "Invalid user status.",
        422,
      );
      const nextStatus = b.status as "active" | "suspended" | "revoked";
      const u = s.users.find((x) => x.id === b.userId);
      requireThat(u, "User not found.", 404);
      if (!isAdminRole(p.role)) {
        requireThat(
          !isPrivilegedRole(u.role),
          "Coordinators cannot manage admin or coordinator accounts.",
          403,
        );
      }
      if (u.id === user && nextStatus !== "active") {
        throw new Problem("You cannot suspend or revoke your own account.", 403);
      }
      if (
        u.role === "admin" &&
        u.status === "active" &&
        nextStatus !== "active"
      ) {
        requireThat(
          countActiveAdmins(s) > 1,
          "Cannot suspend or revoke the last active administrator.",
          409,
        );
      }
      const prevStatus = u.status;
      u.status = nextStatus;
      u.updatedAt = now;
      pushHistory(u, {
        time: now,
        user,
        action: "user_status",
        reason: b.reason,
        before: { status: prevStatus },
        after: { status: nextStatus },
      });
      targetUser = u;
      category = "security";
      resource = u.id;
      eventReason = b.reason;
      detail += " · " + u.id + " · " + prevStatus + " -> " + nextStatus;
      break;
    }
    case "invite_create": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(
        b.email && emailSchema.safeParse(b.email).success,
        "A valid email address is required.",
        422,
      );
      requireThat(
        b.displayName && b.displayName.length > 0,
        "Display name is required.",
        422,
      );
      requireThat(b.role, "Role is required.", 422);
      if (!isAdminRole(p.role)) {
        requireThat(
          !isPrivilegedRole(b.role),
          "Coordinators can only invite point managers, shelter staff, or volunteers.",
          403,
        );
      }
      const siteIds = validateSiteIdsForRole(s, b.role, b.siteIds ?? []);
      const hours = b.expiresInHours ?? 72;
      inviteToken = randomBytes(24).toString("base64url");
      const tokenHash = hash(inviteToken);
      const needsApproval =
        (!isAdminRole(p.role) &&
          (b.role === "point_manager" || b.role === "shelter_staff")) ||
        b.requireApproval === true;
      const invStatus: InviteStatus = needsApproval ? "pending" : "approved";
      const inv: Invitation = {
        scope,
        id: id(),
        email: b.email,
        displayName: b.displayName,
        role: b.role,
        siteIds,
        status: invStatus,
        tokenHash,
        createdAt: now,
        expiresAt: now + Math.round(hours * 3600000),
        createdBy: user,
        decidedBy: invStatus === "approved" ? user : undefined,
        decidedAt: invStatus === "approved" ? now : undefined,
        note: b.notes || b.reason,
      };
      s.invitations.unshift(inv);
      invitation = inv;
      category = "security";
      resource = inv.id;
      eventReason = b.reason;
      detail += " · " + inv.id + " · " + inv.role + " · " + inv.status;
      break;
    }
    case "invite_status": {
      requireThat(
        privileged,
        "Coordinator or administrator role required.",
        403,
      );
      requireThat(
        b.invitationId && b.inviteAction,
        "Invitation ID and action are required.",
        422,
      );
      const inv = s.invitations.find((x) => x.id === b.invitationId);
      requireThat(inv, "Invitation not found.", 404);
      const prevStatus = inv.status;
      switch (b.inviteAction) {
        case "approve":
          requireThat(
            isAdminRole(p.role),
            "Only an administrator can approve invitations.",
            403,
          );
          requireThat(
            inv.status === "pending",
            "Only pending invitations can be approved.",
            409,
          );
          requireThat(inv.expiresAt > now, "Invitation has expired.", 409);
          inv.status = "approved";
          inv.decidedBy = user;
          inv.decidedAt = now;
          break;
        case "reject":
          requireThat(
            inv.status === "pending" || inv.status === "approved",
            "Only pending or approved invitations can be rejected.",
            409,
          );
          if (!isAdminRole(p.role)) {
            requireThat(
              inv.role === "volunteer" && inv.createdBy === user,
              "Coordinators can only reject volunteer invitations they created.",
              403,
            );
          }
          inv.status = "rejected";
          inv.decidedBy = user;
          inv.decidedAt = now;
          break;
        case "revoke":
          requireThat(
            inv.status === "pending" || inv.status === "approved",
            "Only pending or approved invitations can be revoked.",
            409,
          );
          if (!isAdminRole(p.role)) {
            requireThat(
              !isPrivilegedRole(inv.role) && inv.createdBy === user,
              "Coordinators can only revoke non-privileged invitations they created.",
              403,
            );
          }
          inv.status = "revoked";
          inv.decidedBy = user;
          inv.decidedAt = now;
          break;
      }
      if (b.reason !== undefined) inv.note = b.reason;
      invitation = inv;
      category = "security";
      resource = inv.id;
      eventReason = b.reason;
      detail +=
        " · " +
        inv.id +
        " · " +
        b.inviteAction +
        " · " +
        prevStatus +
        " -> " +
        inv.status;
      break;
    }
    case "weather":
      requireThat(p.role === "system", "Scheduled service only.", 403);
      requireThat(
        typeof b.low === "number" && Number.isFinite(b.low),
        "Valid finite temperature required.",
        422,
      );
      s.low = b.low;
      detail += " · " + b.low;
      break;
    case "expire": {
      requireThat(p.role === "system", "Scheduled service only.", 403);
      const limit = b.maxCount ?? 45;
      let expiredCount = 0;
      for (const c of s.claims) {
        if (expiredCount >= limit) break;
        if (c.status === "Reserved" && c.expires <= now) {
          c.status = "Expired";
          c.surplus = 0;
          expiredCount++;
          detail += " · " + c.id;
        }
      }
      break;
    }
    default: {
      const c = s.claims.find((x) => x.id === b.claim);
      requireThat(c && active(c));
      requireThat(
        privileged || (p.role === "volunteer" && c.user === user),
        "This is another volunteer's run.",
        403,
      );
      const l = s.lots.find((x) => x.id === c.lot);
      const n = s.needs.find((x) => x.id === c.need);
      requireThat(l && n, "Referenced lot or need not found.", 409);
      resource = c.id;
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
          requireThat(
            c.status === "Reserved",
            "Picked-up claims cannot be released; deliver or reroute instead.",
          );
          c.status = "Released";
          c.surplus = 0;
          break;
        case "pickup": {
          const qty = b.qty ?? 0;
          requireThat(
            c.status === "Reserved" && qty > 0 && qty <= c.qty && !c.surplus,
            "Resolve any surplus and check pickup count.",
          );
          const diff = c.qty - qty;
          if (diff) {
            const pickupReason = b.reason ?? "Missing";
            requireThat(
              pickupReason === "Missing" ||
                pickupReason === "Damp" ||
                pickupReason === "Damaged",
              "Invalid pickup discrepancy reason.",
              422,
            );
            const beforeQty = l.qty;
            detail += " · " + beforeQty + " -> " + (beforeQty - diff) + " · " + pickupReason;
            eventReason = pickupReason;
            l.qty -= diff;
            c.qty = qty;
            pushHistory(l, {
              time: now,
              user,
              action: "pickup_shortage",
              reason: pickupReason,
              before: { qty: beforeQty },
              after: { qty: l.qty },
            });
            if (pickupReason !== "Missing") {
              const childCond =
                pickupReason === "Damp" ? "Needs wash" : "Damaged";
              s.lots.push({
                scope: l.scope,
                site: l.site,
                item: l.item,
                size: l.size,
                warmth: l.warmth,
                source: l.source,
                notes: l.notes,
                photo: l.photo,
                id: l.id + "-" + id(),
                qty: diff,
                condition: childCond,
                status: "active",
                history: [
                  {
                    time: now,
                    user,
                    action: "quarantine_split",
                    reason: pickupReason,
                    after: {
                      qty: diff,
                      condition: childCond,
                      status: "active",
                      parentLot: l.id,
                    },
                  },
                ],
              });
            }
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
          const m = matches(
            s,
            user,
            c,
            weatherOptions?.weatherMap,
            weatherOptions?.weatherConfig,
          ).find((x) => x.n.id === b.need);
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
          detail += " · " + m.qty + " -> " + b.need;
          break;
        }
        case "deliver": {
          requireThat(
            c.status === "En route" && isOpenNeed(n) && !c.surplus,
            "Review updated shelter needs first",
          );
          requireThat(
            (n.lock ?? 0) <= now,
            "Too many attempts. Wait five minutes.",
            429,
          );
          if (!safeEqualHex(hash(n.id + b.pin), n.hash)) {
            n.attempts = (n.attempts ?? 0) + 1;
            if (n.attempts >= 5) {
              n.lock = now + 300000;
              n.attempts = 0;
            }
            error = "Incorrect shelter PIN";
            category = "security";
            detail = "Failed handover · " + c.id;
          } else {
            n.attempts = 0;
            c.status = "Delivered";
            c.done = now;
            const photo = b.photo || undefined;
            c.photo = photo;
            if (photo) {
              recordPhoto(photo, "delivery", n.site, { claim: c.id });
            }
          }
          break;
        }
      }
    }
  }

  allocate(s, now);
  const errors = audit(s);
  requireThat(!errors.length, errors.join(", "), 500);
  s.version++;
  s.events.unshift({
    id: id(),
    time: now,
    user,
    detail,
    category,
    op: b.op,
    resource,
    reason: eventReason,
  });
  return { s, pin, inviteToken, error, targetUser, invitation };
}

export function acceptInvitation(
  original: State,
  params: { tokenHash: string; username: string; displayName?: string },
  now = Date.now(),
) {
  const s = normalizeState(structuredClone(original));
  const inv = s.invitations.find((x) => x.tokenHash === params.tokenHash);
  requireThat(inv, "Invitation not found.", 404);
  requireThat(inv.expiresAt > now, "Invitation has expired.", 409);
  if (inv.status === "pending") {
    throw new Problem("Invitation awaiting administrator approval", 409);
  }
  requireThat(inv.status === "approved", "Invitation is no longer valid.", 409);

  const username = params.username.trim();
  requireThat(
    usernamePattern.test(username),
    "Username must be 3-32 characters (letters, numbers, ., _, -).",
    422,
  );
  requireThat(
    !isReservedUsername(username),
    "That username is reserved.",
    422,
  );
  requireThat(
    !s.users.some((u) => u.id === username),
    "Username is already taken.",
    409,
  );

  const displayName = params.displayName?.trim() || inv.displayName;
  const user: UserRecord = {
    scope: s.scope,
    id: username,
    email: inv.email,
    displayName,
    role: inv.role,
    siteIds: [...inv.siteIds],
    status: "active",
    createdAt: now,
    updatedAt: now,
    createdBy: inv.createdBy,
    history: [
      {
        time: now,
        user: username,
        action: "invite_accepted",
        after: {
          role: inv.role,
          siteIds: [...inv.siteIds],
          status: "active",
          invitationId: inv.id,
        },
      },
    ],
  };
  s.users.push(user);
  inv.status = "accepted";
  inv.acceptedBy = username;
  inv.acceptedAt = now;

  const errors = audit(s);
  requireThat(!errors.length, errors.join(", "), 500);
  s.version++;
  s.events.unshift({
    id: id(),
    time: now,
    user: username,
    category: "security",
    op: "invite_accept",
    resource: inv.id,
    detail: "invite_accept · " + inv.id + " · " + inv.role,
  });
  return { s, user, invitation: inv };
}

/** @deprecated Use `projectState` from `./projections.ts` for role-scoped reads. Retained for tests. */
export function view(s: State, p: Person) {
  return {
    ...s,
    needs: s.needs.map(({ hash: _h, attempts: _a, lock: _l, ...n }) => n),
    invitations: s.invitations.map(({ tokenHash: _t, ...inv }) => inv),
    events: p.role === "admin" ? s.events : [],
  };
}
