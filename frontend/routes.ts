export type AuthMode = "signin" | "signup" | "invite";

export type AppRouteKey =
  | "overview"
  | "intake"
  | "route"
  | "shelters"
  | "distribution"
  | "analytics"
  | "weather"
  | "sites"
  | "users"
  | "audit"
  | "verify"
  | "profile";

export type RouteResolution =
  | { kind: "landing"; redirect?: string }
  | { kind: "auth"; mode: AuthMode; redirect?: string }
  | { kind: "app"; key: AppRouteKey; redirect?: string }
  | { kind: "not_found"; path: string };

export const APP_PATHS: Record<AppRouteKey, string> = {
  overview: "/app",
  intake: "/app/intake",
  route: "/app/route",
  shelters: "/app/shelters",
  weather: "/app/weather",
  distribution: "/app/distribution",
  analytics: "/app/analytics",
  sites: "/app/sites",
  users: "/app/users",
  audit: "/app/audit",
  verify: "/app/verify",
  profile: "/app/profile",
};

export const AUTH_PATHS: Record<AuthMode, string> = {
  signin: "/login",
  signup: "/signup",
  invite: "/invite",
};

const LEGACY_APP_MAP: Record<string, AppRouteKey> = {
  "/intake": "intake",
  "/route": "route",
  "/shelter": "shelters",
  "/shelters": "shelters",
  "/needs": "shelters",
  "/weather": "weather",
  "/distribution": "distribution",
  "/analytics": "analytics",
  "/sites": "sites",
  "/users": "users",
  "/audit": "audit",
  "/verify": "verify",
  "/profile": "profile",
};

export function normalizePathname(raw: string): string {
  const trimmed = (raw || "/").trim().replace(/\/+$/, "");
  return trimmed || "/";
}

export function resolveRoute(pathname: string, search = ""): RouteResolution {
  const path = normalizePathname(pathname);
  const params = new URLSearchParams(search);
  const hasInvite = params.has("invite");

  // Invite token deep link on legacy "/" or "/login" goes straight to /invite
  if (hasInvite && (path === "/" || path === "/login" || path === "/signin")) {
    return { kind: "auth", mode: "invite", redirect: `/invite${search}` };
  }

  // Canonical public homepage
  if (path === "/") return { kind: "landing" };
  if (path === "/home" || path === "/welcome") {
    return { kind: "landing", redirect: "/" };
  }

  // Canonical auth routes
  if (path === "/login") return { kind: "auth", mode: "signin" };
  if (path === "/signin") return { kind: "auth", mode: "signin", redirect: `/login${search}` };
  if (path === "/signup") return { kind: "auth", mode: "signup" };
  if (path === "/invite") return { kind: "auth", mode: "invite" };

  // Canonical authenticated workspace routes (/app and /app/*)
  if (path === "/app" || path === "/app/overview") {
    return {
      kind: "app",
      key: "overview",
      ...(path === "/app/overview" ? { redirect: "/app" } : {}),
    };
  }
  for (const [key, canonical] of Object.entries(APP_PATHS) as [AppRouteKey, string][]) {
    if (key !== "overview" && path === canonical) {
      return { kind: "app", key };
    }
  }
  // Support /app/shelter and /app/needs aliases cleanly
  if (path === "/app/shelter" || path === "/app/needs") {
    return { kind: "app", key: "shelters", redirect: "/app/shelters" };
  }

  // Legacy top-level app route aliases (redirect cleanly to /app/*)
  const legacyKey = LEGACY_APP_MAP[path];
  if (legacyKey) {
    return { kind: "app", key: legacyKey, redirect: `${APP_PATHS[legacyKey]}${search}` };
  }

  return { kind: "not_found", path };
}

export function sanitizeNextPath(next: string | null | undefined): string {
  if (!next || typeof next !== "string") return "/app";
  if (!next.startsWith("/app")) return "/app";
  if (next.includes("\\") || next.includes("//") || next.includes("://")) return "/app";
  if (/[\u0000-\u001f\u007f]/.test(next)) return "/app";
  const qIdx = next.indexOf("?");
  const hIdx = next.indexOf("#");
  const cut = qIdx === -1 ? hIdx : hIdx === -1 ? qIdx : Math.min(qIdx, hIdx);
  const pathnameOnly = cut === -1 ? next : next.slice(0, cut);
  if (resolveRoute(pathnameOnly).kind !== "app") return "/app";
  return next;
}
