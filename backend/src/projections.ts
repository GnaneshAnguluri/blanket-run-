import {
  type Claim,
  type DemandSummary,
  type Invitation,
  type Lot,
  type MatchResult,
  type Need,
  type Person,
  type Profile,
  type Site,
  type State,
  type StockSummary,
  type UserRecord,
  clean,
  demand,
  isActiveSite,
  isOpenNeed,
  matches,
  needState,
  stock,
  userSiteIds,
} from "../../packages/shared.ts";
import { canViewPhoto, isPrivilegedRole } from "./auth.ts";
import { Problem } from "./domain.ts";
import type {
  ShelterWeatherRecord,
  WeatherConfig,
} from "../../packages/weather-types.ts";

function computeStock(s: State, lot: Lot): StockSummary {
  const { _stock: _ignored, ...rawLot } = lot;
  return stock(s, rawLot);
}

function computeDemand(s: State, need: Need): DemandSummary {
  const { _demand: _ignored, ...rawNeed } = need;
  return demand(s, rawNeed);
}

function fullSite(x: Site): Site {
  return {
    ...x,
    status: x.status ?? "active",
    ...(x.history ? { history: [...x.history] } : {}),
  };
}

function minimalSite(x: Site): Site {
  return {
    id: x.id,
    scope: x.scope,
    name: x.name,
    ward: x.ward,
    kind: x.kind,
    lat: x.lat,
    lng: x.lng,
    status: x.status ?? "active",
  };
}

function fullLot(s: State, l: Lot): Lot {
  return {
    ...l,
    status: l.status ?? "active",
    ...(l.history ? { history: [...l.history] } : {}),
    _stock: computeStock(s, l),
  };
}

function minimalLot(s: State, l: Lot, includePhoto: boolean): Lot {
  return {
    id: l.id,
    scope: l.scope,
    site: l.site,
    item: l.item,
    size: l.size,
    warmth: l.warmth,
    qty: l.qty,
    condition: l.condition,
    ...(includePhoto && l.photo !== undefined ? { photo: l.photo } : {}),
    status: l.status ?? "active",
    _stock: computeStock(s, l),
  };
}

function sanitizedNeed(s: State, n: Need): Need {
  const {
    hash: _hash,
    attempts: _attempts,
    lock: _lock,
    _demand: _ignored,
    ...rest
  } = n;
  const status = needState(n);
  return {
    ...rest,
    status,
    open: status === "open",
    ...(n.history ? { history: [...n.history] } : {}),
    _demand: computeDemand(s, n),
  };
}

function minimalNeed(s: State, n: Need): Need {
  const status = needState(n);
  return {
    id: n.id,
    scope: n.scope,
    site: n.site,
    item: n.item,
    size: n.size,
    warmth: n.warmth,
    qty: n.qty,
    priority: n.priority,
    open: status === "open",
    status,
    _demand: computeDemand(s, n),
  };
}

function reducedPointClaim(c: Claim): Claim {
  return {
    id: c.id,
    scope: c.scope,
    lot: c.lot,
    need: c.need,
    user: c.user,
    qty: c.qty,
    status: c.status,
    expires: c.expires,
    created: c.created,
    ...(c.done !== undefined ? { done: c.done } : {}),
    surplus: c.surplus,
  };
}

function sanitizedInvitation(inv: Invitation): Invitation {
  const { tokenHash: _tokenHash, ...rest } = inv;
  return {
    ...rest,
    siteIds: [...inv.siteIds],
  };
}

function coordinatorProfile(profile: Profile): Profile {
  return {
    id: profile.id,
    vehicle: profile.vehicle,
    ...(profile.displayName !== undefined
      ? { displayName: profile.displayName }
      : {}),
    ...(profile.updatedAt !== undefined
      ? { updatedAt: profile.updatedAt }
      : {}),
  };
}

function coordinatorUser(u: UserRecord, actorId: string): UserRecord {
  const { phone, ...rest } = u;
  return {
    ...rest,
    ...(u.id === actorId && phone !== undefined ? { phone } : {}),
    siteIds: [...u.siteIds],
    history: [],
  };
}

function assertReadablePrincipal(s: State, p: Person): void {
  if (p.role === "system") {
    throw new Problem("Access denied", 403);
  }
  if (s.scope !== p.scope) {
    throw new Problem("Outside your organization", 403);
  }
}

export function projectState(s: State, p: Person): State {
  assertReadablePrincipal(s, p);

  const base = {
    scope: s.scope,
    version: s.version,
    ...(s.low !== undefined ? { low: s.low } : {}),
  };

  if (p.role === "admin") {
    return {
      ...base,
      sites: s.sites.map(fullSite),
      lots: s.lots.map((l) => fullLot(s, l)),
      needs: s.needs.map((n) => sanitizedNeed(s, n)),
      claims: s.claims.map((c) => ({ ...c })),
      profiles: s.profiles.map((x) => ({ ...x })),
      users: s.users.map((u) => ({
        ...u,
        siteIds: [...u.siteIds],
        history: [...u.history],
      })),
      invitations: s.invitations.map(sanitizedInvitation),
      photos: s.photos.map((ph) => ({ ...ph })),
      events: s.events.map((e) => ({ ...e })),
    };
  }

  if (p.role === "coordinator") {
    return {
      ...base,
      sites: s.sites.map(fullSite),
      lots: s.lots.map((l) => fullLot(s, l)),
      needs: s.needs.map((n) => sanitizedNeed(s, n)),
      claims: s.claims.map((c) => ({ ...c })),
      profiles: s.profiles.map((profile) =>
        profile.id === p.id ? { ...profile } : coordinatorProfile(profile),
      ),
      users: s.users
        .filter((u) => !isPrivilegedRole(u.role))
        .map((u) => coordinatorUser(u, p.id)),
      invitations: s.invitations
        .filter((inv) => !isPrivilegedRole(inv.role))
        .map(sanitizedInvitation),
      photos: s.photos.map((ph) => ({ ...ph })),
      events: [],
    };
  }

  const siteMap = new Map(s.sites.map((x) => [x.id, x]));
  const assignedIds = new Set(userSiteIds(p));
  const ownProfile = s.profiles
    .filter((x) => x.id === p.id)
    .map((x) => ({ ...x }));

  if (p.role === "point_manager") {
    const pmLots = s.lots.filter((l) => assignedIds.has(l.site));
    const pmLotIds = new Set(pmLots.map((l) => l.id));
    const pmClaims = s.claims.filter((c) => pmLotIds.has(c.lot));
    const claimNeedIds = new Set(pmClaims.map((c) => c.need));
    const availableCleanLots = pmLots.filter(
      (l) => clean(l) && computeStock(s, l).left > 0,
    );

    const pmNeeds = s.needs.filter((n) => {
      if (claimNeedIds.has(n.id)) return true;
      if (!isOpenNeed(n)) return false;
      if (!isActiveSite(siteMap.get(n.site))) return false;
      if (computeDemand(s, n).gap <= 0) return false;
      return availableCleanLots.some(
        (l) =>
          l.item === n.item &&
          (n.size === "Any" || l.size === n.size) &&
          l.warmth >= n.warmth,
      );
    });

    const referencedSiteIds = new Set<string>();
    for (const n of pmNeeds) referencedSiteIds.add(n.site);
    for (const c of pmClaims) {
      const n = s.needs.find((x) => x.id === c.need);
      if (n) referencedSiteIds.add(n.site);
    }

    const pmSites = s.sites.flatMap((x) => {
      if (assignedIds.has(x.id)) return [fullSite(x)];
      if (referencedSiteIds.has(x.id)) return [minimalSite(x)];
      return [];
    });

    return {
      ...base,
      sites: pmSites,
      lots: pmLots.map((l) => fullLot(s, l)),
      needs: pmNeeds.map((n) => minimalNeed(s, n)),
      claims: pmClaims.map(reducedPointClaim),
      profiles: ownProfile,
      users: [],
      invitations: [],
      photos: s.photos
        .filter((ph) => ph.kind === "lot" && assignedIds.has(ph.site))
        .map((ph) => ({ ...ph })),
      events: [],
    };
  }

  if (p.role === "shelter_staff") {
    const shelterNeeds = s.needs.filter((n) => assignedIds.has(n.site));
    const shelterNeedIds = new Set(shelterNeeds.map((n) => n.id));
    const shelterClaims = s.claims.filter((c) => shelterNeedIds.has(c.need));
    const claimLotIds = new Set(shelterClaims.map((c) => c.lot));
    const shelterLots = s.lots.filter((l) => claimLotIds.has(l.id));

    const referencedPointIds = new Set<string>();
    for (const l of shelterLots) referencedPointIds.add(l.site);

    const shelterSites = s.sites.flatMap((x) => {
      if (assignedIds.has(x.id)) return [fullSite(x)];
      if (referencedPointIds.has(x.id)) return [minimalSite(x)];
      return [];
    });

    return {
      ...base,
      sites: shelterSites,
      lots: shelterLots.map((l) => minimalLot(s, l, false)),
      needs: shelterNeeds.map((n) => sanitizedNeed(s, n)),
      claims: shelterClaims.map((c) => ({ ...c })),
      profiles: ownProfile,
      users: [],
      invitations: [],
      photos: s.photos
        .filter((ph) => ph.kind === "delivery" && assignedIds.has(ph.site))
        .map((ph) => ({ ...ph })),
      events: [],
    };
  }

  // volunteer projection
  const ownClaims = s.claims.filter((c) => c.user === p.id);
  const ownClaimLotIds = new Set(ownClaims.map((c) => c.lot));
  const ownClaimNeedIds = new Set(ownClaims.map((c) => c.need));

  const visibleLots = s.lots.filter(
    (l) =>
      ownClaimLotIds.has(l.id) ||
      (clean(l) &&
        isActiveSite(siteMap.get(l.site)) &&
        computeStock(s, l).left > 0),
  );
  const visibleNeeds = s.needs.filter(
    (n) =>
      ownClaimNeedIds.has(n.id) ||
      (isOpenNeed(n) &&
        isActiveSite(siteMap.get(n.site)) &&
        computeDemand(s, n).gap > 0),
  );

  const ownClaimSiteIds = new Set<string>();
  for (const l of s.lots) {
    if (ownClaimLotIds.has(l.id)) ownClaimSiteIds.add(l.site);
  }
  for (const n of s.needs) {
    if (ownClaimNeedIds.has(n.id)) ownClaimSiteIds.add(n.site);
  }

  const visibleSites = s.sites
    .filter((x) => isActiveSite(x) || ownClaimSiteIds.has(x.id))
    .map(minimalSite);

  return {
    ...base,
    sites: visibleSites,
    lots: visibleLots.map((l) => minimalLot(s, l, true)),
    needs: visibleNeeds.map((n) => minimalNeed(s, n)),
    claims: ownClaims.map((c) => ({ ...c })),
    profiles: ownProfile,
    users: [],
    invitations: [],
    photos: s.photos
      .filter((ph) => canViewPhoto(p, s, ph))
      .map((ph) => ({ ...ph })),
    events: [],
  };
}

export function projectSites(s: State, p: Person): Site[] {
  return projectState(s, p).sites;
}

export function projectUsers(
  s: State,
  p: Person,
): { users: UserRecord[]; invitations: Invitation[] } {
  assertReadablePrincipal(s, p);
  if (!isPrivilegedRole(p.role)) {
    throw new Problem("Access denied", 403);
  }
  if (p.role === "admin") {
    return {
      users: s.users.map((u) => ({
        ...u,
        siteIds: [...u.siteIds],
        history: [...u.history],
      })),
      invitations: s.invitations.map(sanitizedInvitation),
    };
  }
  return {
    users: s.users
      .filter((u) => !isPrivilegedRole(u.role))
      .map((u) => coordinatorUser(u, p.id)),
    invitations: s.invitations
      .filter((inv) => !isPrivilegedRole(inv.role))
      .map(sanitizedInvitation),
  };
}

export function projectMatches(
  s: State,
  p: Person,
  weatherMap?: Record<string, ShelterWeatherRecord>,
  weatherConfig?: WeatherConfig,
): MatchResult[] {
  assertReadablePrincipal(s, p);
  if (!isPrivilegedRole(p.role) && p.role !== "volunteer") {
    throw new Problem("Access denied", 403);
  }
  return matches(s, p.id, undefined, weatherMap, weatherConfig).map((m) => ({
    l: minimalLot(s, m.l, true),
    n: minimalNeed(s, m.n),
    qty: m.qty,
    km: m.km,
    score: m.score,
    ...(m.weatherExplanation ? { weatherExplanation: m.weatherExplanation } : {}),
    ...(m.weatherTempC !== undefined ? { weatherTempC: m.weatherTempC } : {}),
  }));
}
