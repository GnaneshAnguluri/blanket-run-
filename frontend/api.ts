import { del, get, set, update } from "idb-keyval";
import {
  normalizeState,
  roles,
  type Invitation,
  type InviteStatus,
  type MatchResult,
  type Person,
  type Role,
  type Site,
  type State,
  type UserRecord,
} from "../packages/shared";
import type {
  OrgWeatherSummary,
  WeatherConfig,
  WeatherRefreshSummary,
} from "../packages/weather-types";
import { sanitizeNextPath } from "./routes";

const env = import.meta.env;
export const url = env.VITE_API_URL?.replace(/\/$/, "") || "";
export const local = !url && env.DEV;
export const publicSignupEnabled = !local && env.VITE_PUBLIC_SIGNUP !== "false";
export const username = sessionStorage.user || "Karthik";

export const localUsers = [
  { id: "Karthik", role: "admin", label: "Karthik (admin)" },
  { id: "Ananya", role: "coordinator", label: "Ananya (coordinator)" },
  {
    id: "Vikram",
    role: "point_manager",
    label: "Vikram (point_manager: Hauz Khas & Green Park)",
  },
  {
    id: "Meera",
    role: "shelter_staff",
    label: "Meera (shelter_staff: Asha & Savera shelters)",
  },
  { id: "Dev", role: "volunteer", label: "Dev (volunteer)" },
  { id: "Mira", role: "volunteer", label: "Mira (volunteer)" },
  { id: "Ria", role: "volunteer", label: "Ria (volunteer)" },
  {
    id: "SuspendedUser",
    role: "volunteer",
    label: "SuspendedUser (suspended volunteer)",
  },
] as const;

export type ApiError = Error & { status?: number };

export function makeApiError(status: number | undefined, message: string): ApiError {
  return Object.assign(new Error(message), status !== undefined ? { status } : {});
}

let token = "";
let amplifyConfigured: Promise<void> | null = null;

function ensureAmplifyConfigured(): Promise<void> {
  if (local) return Promise.resolve();
  if (!env.VITE_POOL_ID || !env.VITE_CLIENT_ID) {
    return Promise.reject(
      makeApiError(
        undefined,
        "Auth is not configured (missing VITE_POOL_ID or VITE_CLIENT_ID)",
      ),
    );
  }
  if (!amplifyConfigured) {
    amplifyConfigured = import("aws-amplify")
      .then(({ Amplify }) => {
        Amplify.configure({
          Auth: {
            Cognito: {
              userPoolId: env.VITE_POOL_ID,
              userPoolClientId: env.VITE_CLIENT_ID,
            },
          },
        });
      })
      .catch((err) => {
        amplifyConfigured = null;
        throw err;
      });
  }
  return amplifyConfigured;
}

if (!local && env.VITE_POOL_ID && env.VITE_CLIENT_ID) {
  void ensureAmplifyConfigured().catch(() => {});
}

function tokenPayload(jwt: string): Record<string, unknown> | undefined {
  try {
    const part = jwt.split(".")[1];
    if (!part) return undefined;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const pad = (4 - (b64.length % 4)) % 4;
    return JSON.parse(atob(b64 + "=".repeat(pad)));
  } catch {
    return undefined;
  }
}

function isTokenValid(jwt: string, skewSeconds = 60): boolean {
  if (!jwt) return false;
  const exp = Number(tokenPayload(jwt)?.exp || 0);
  return exp > Math.floor(Date.now() / 1000) + skewSeconds;
}

function normalizeAuthError(err: unknown): ApiError {
  const e = err as { name?: string; message?: string; status?: number } | null;
  if (e && typeof e.status === "number") return e as ApiError;
  const name = String(e?.name || "");
  const msg = String(e?.message || "Please sign in");
  const isExpiredRefresh =
    name === "InvalidParameterException" &&
    /refresh|token|expired|session/i.test(msg);
  if (
    name === "NotAuthorizedException" ||
    name === "UserNotFoundException" ||
    name === "UserUnauthenticatedException" ||
    isExpiredRefresh
  ) {
    token = "";
    return makeApiError(401, msg || "Please sign in");
  }
  return makeApiError(undefined, msg);
}

export function clearTokenCache(): void {
  token = "";
  try {
    delete sessionStorage.guestToken;
  } catch {
    // Ignore storage errors.
  }
}

function activeGuestToken(): string {
  const saved = sessionStorage.guestToken || "";
  if (isTokenValid(saved, 60)) return saved;
  delete sessionStorage.guestToken;
  return "";
}

export const peekIsGuest = (): boolean =>
  !local && isTokenValid(sessionStorage.guestToken || "", 60);

export const isGuest = (): boolean => peekIsGuest();

function withTimeout(
  ms: number,
  signal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(
    () => ctrl.abort(new DOMException("Request timed out", "TimeoutError")),
    ms,
  );
  const onAbort = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) ctrl.abort(signal.reason);
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

async function parseJsonResponse(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, any>)
      : {};
  } catch {
    return { message: text.slice(0, 200) };
  }
}

function publicBase(): string {
  if (!local && !url) {
    throw makeApiError(undefined, "API URL not configured");
  }
  return local ? "" : url;
}

export type PublicCollectionCentre = {
  id: string;
  name: string;
  ward: string;
  address?: string;
  contact?: string;
  status: "active";
  lat: number | null;
  lng: number | null;
  hasCoordinates: boolean;
};

export async function fetchPublicCentres(
  signal?: AbortSignal,
): Promise<PublicCollectionCentre[]> {
  const req = withTimeout(15000, signal);
  try {
    const res = await fetch(publicBase() + "/api/public/centres", {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: req.signal,
    });
    const data = await parseJsonResponse(res);
    if (!res.ok) {
      throw makeApiError(
        res.status,
        String(data.message || "Could not load collection centres"),
      );
    }
    if (!Array.isArray(data.centres)) {
      throw makeApiError(
        undefined,
        "Invalid response while loading collection centres",
      );
    }
    return data.centres as PublicCollectionCentre[];
  } finally {
    req.cleanup();
  }
}

export async function guestLogin(): Promise<void> {
  if (local || !url) {
    throw makeApiError(undefined, "Guest demo is only available in cloud mode");
  }
  const res = await fetch(url + "/api/guest", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok || !data.idToken) {
    throw makeApiError(res.status, data.message || "Guest demo unavailable");
  }
  sessionStorage.guestToken = String(data.idToken);
  token = String(data.idToken);
}

export async function demoLogin(role: Role): Promise<void> {
  if (local || !url) {
    throw makeApiError(undefined, "Judge demo is only available in cloud mode");
  }
  const res = await fetch(url + "/api/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok || !data.idToken) {
    throw makeApiError(res.status, data.message || "Judge demo unavailable");
  }
  sessionStorage.guestToken = String(data.idToken);
  token = String(data.idToken);
}

export async function signup(payload: {
  username: string;
  email: string;
  password: string;
}): Promise<{ ok: boolean; username: string; role: string; scope: string }> {
  const base = publicBase();
  const res = await fetch(base + "/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: payload.username,
      email: payload.email,
      password: payload.password,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw makeApiError(res.status, data.message || "Could not create account");
  }
  return data as { ok: boolean; username: string; role: string; scope: string };
}

export type InvitationPreview = {
  scope: string;
  role: Role;
  status: InviteStatus;
  expiresAt: number;
  siteCount: number;
};

export async function previewInvitation(
  inviteToken: string,
): Promise<InvitationPreview> {
  const base = publicBase();
  const res = await fetch(base + "/api/invitations/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: inviteToken.trim() }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw makeApiError(
      res.status,
      data.message || "Could not preview invitation",
    );
  }
  return data as InvitationPreview;
}

export async function acceptInvitationApi(payload: {
  token: string;
  username: string;
  password: string;
  displayName?: string;
}): Promise<{ ok: boolean; username: string; role: Role; scope: string }> {
  const base = publicBase();
  const res = await fetch(base + "/api/invitations/accept", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: payload.token.trim(),
      username: payload.username.trim(),
      password: payload.password,
      ...(payload.displayName?.trim()
        ? { displayName: payload.displayName.trim() }
        : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw makeApiError(
      res.status,
      data.message || "Could not accept invitation",
    );
  }
  return data as { ok: boolean; username: string; role: Role; scope: string };
}

export async function login(
  name: string,
  password: string,
  newPassword: string,
): Promise<void> {
  if (local) {
    sessionStorage.user = name;
    const next = sanitizeNextPath(
      new URLSearchParams(location.search).get("next"),
    );
    location.href = next;
    return;
  }
  await ensureAmplifyConfigured();
  const auth = await import("aws-amplify/auth");
  if (name) {
    delete sessionStorage.guestToken;
    token = "";
    try {
      const r = await auth.signIn({ username: name, password });
      if (
        r.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED"
      ) {
        if (!newPassword) {
          throw makeApiError(422, "Enter a permanent password too");
        }
        await auth.confirmSignIn({ challengeResponse: newPassword });
      }
      const nextToken =
        (await auth.fetchAuthSession()).tokens?.idToken?.toString() || "";
      if (!isTokenValid(nextToken, 60)) {
        token = "";
        throw makeApiError(401, "Please sign in");
      }
      token = nextToken;
    } catch (err) {
      throw normalizeAuthError(err);
    }
    return;
  }
  const guest = activeGuestToken();
  if (guest) {
    token = guest;
    return;
  }
  if (isTokenValid(token, 60)) {
    return;
  }
  try {
    const nextToken =
      (await auth.fetchAuthSession()).tokens?.idToken?.toString() || "";
    if (!isTokenValid(nextToken, 60)) {
      token = "";
      throw makeApiError(401, "Session expired. Please sign in again.");
    }
    token = nextToken;
  } catch (err) {
    throw normalizeAuthError(err);
  }
}

export async function logout(): Promise<void> {
  const wasGuest = peekIsGuest();
  await clearBoardCache();
  clearTokenCache();
  if (!local && !wasGuest) {
    try {
      await (await import("aws-amplify/auth")).signOut();
    } catch {
      // Clear local route even if remote signOut fails.
    }
  }
  location.href = "/login";
}

export type Action = Record<string, unknown> & { op: string; version: number };
export type Board = { state: State; person: Person };
export type ActionResponse = {
  status: number;
  message: string;
  pin?: string;
  inviteToken?: string;
  version?: number;
  user?: UserRecord;
  invitation?: Omit<Invitation, "tokenHash">;
};

export async function api<T = Record<string, any>>(
  path = "/api/dashboard",
  body?: Record<string, unknown>,
  key = crypto.randomUUID() as string,
  lab = "",
  who = username,
): Promise<T> {
  if (!local && !url) {
    throw makeApiError(undefined, "Set VITE_API_URL or run npm run dev");
  }
  if (!local) {
    await ensureAmplifyConfigured();
    const guest = activeGuestToken();
    if (guest) {
      token = guest;
    } else if (!isTokenValid(token, 60)) {
      try {
        const nextToken =
          (
            await (await import("aws-amplify/auth")).fetchAuthSession()
          ).tokens?.idToken?.toString() || "";
        if (!isTokenValid(nextToken, 60)) {
          token = "";
          throw makeApiError(401, "Session expired. Please sign in again.");
        }
        token = nextToken;
      } catch (err) {
        throw normalizeAuthError(err);
      }
    }
    if (!isTokenValid(token, 0)) {
      token = "";
      throw makeApiError(401, "Please sign in");
    }
  }
  const res = await fetch(url + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(local
        ? { "x-user": who, "x-lab": lab || "demo" }
        : { Authorization: "Bearer " + token }),
      ...(body
        ? { "Content-Type": "application/json", "Idempotency-Key": key }
        : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    if (res.status === 401 && !local) {
      clearTokenCache();
    }
    throw makeApiError(res.status, data.message || "Refresh and retry");
  }
  return data as T;
}

export const fetchDashboard = () => api<Board>("/api/dashboard");
export const fetchSites = () => api<{ sites: Site[] }>("/api/sites");
export const fetchMatches = () => api<{ items: MatchResult[] }>("/api/matches");
export const fetchUsers = () =>
  api<{ users: UserRecord[]; invitations: Invitation[] }>("/api/users");
export const fetchAuditVerify = () =>
  api<{ errors: string[]; version: number; checkedAt: number }>(
    "/api/audit/verify",
  );
export const fetchWeather = () =>
  api<{ status: number; summary: OrgWeatherSummary }>("/api/weather");
export const refreshWeather = (force = false) =>
  api<{ status: number; refresh: WeatherRefreshSummary }>(
    "/api/weather/refresh",
    { force },
  );
export const updateWeatherConfig = (patch: Partial<WeatherConfig>) =>
  api<{ status: number; config: WeatherConfig }>(
    "/api/weather/config",
    patch as Record<string, unknown>,
  );

export const CACHE_SCHEMA_VERSION = 1;

export type CachedBoardEnvelope = {
  schemaVersion: typeof CACHE_SCHEMA_VERSION;
  savedAt: number;
  userId: string;
  scope: string;
  board: Board;
};

const VALID_ROLES = new Set<string>([...roles, "system"]);
const STATE_ARRAY_KEYS = [
  "sites",
  "lots",
  "needs",
  "claims",
  "profiles",
  "users",
  "invitations",
  "photos",
  "events",
] as const;

export function normalizeBoard(raw: unknown): Board | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as { person?: unknown; state?: unknown };
  if (!obj.person || typeof obj.person !== "object" || Array.isArray(obj.person)) {
    return null;
  }
  if (!obj.state || typeof obj.state !== "object" || Array.isArray(obj.state)) {
    return null;
  }
  const p = obj.person as Partial<Person>;
  if (typeof p.id !== "string" || !p.id.trim()) return null;
  if (typeof p.role !== "string" || !VALID_ROLES.has(p.role)) return null;
  if (typeof p.scope !== "string" || !p.scope.trim()) return null;
  const st = obj.state as Partial<State>;
  for (const k of STATE_ARRAY_KEYS) {
    const val = (st as Record<string, unknown>)[k];
    if (val !== undefined && !Array.isArray(val)) return null;
  }
  const scope =
    typeof st.scope === "string" && st.scope.trim()
      ? st.scope.trim()
      : p.scope.trim();
  if (scope !== p.scope) return null;
  const state = normalizeState({ ...st, scope });
  if (!Number.isFinite(state.version) || state.version < 0) return null;
  return {
    person: p as Person,
    state,
  };
}

type CacheIdentity = { userId: string; scope: string; baseKey: string };

function tokenSubStrict(jwt: string): string | null {
  const sub = tokenPayload(jwt)?.sub;
  return typeof sub === "string" && sub.trim() ? sub.trim() : null;
}

function tokenScopeStrict(jwt: string): string | null {
  const payload = tokenPayload(jwt);
  if (!payload) return null;
  const org = payload["custom:orgId"];
  const city = payload["custom:cityCode"];
  if (
    typeof org === "string" &&
    org.trim() &&
    typeof city === "string" &&
    city.trim()
  ) {
    return `${org.trim()}#${city.trim()}`;
  }
  return null;
}

function currentCacheIdentity(): CacheIdentity | null {
  if (local) {
    const userId = String(username || "").trim();
    if (!userId) return null;
    const scope = "demo";
    return { userId, scope, baseKey: `${url}|${scope}|${userId}` };
  }
  const activeJwt = isTokenValid(token, 0) ? token : activeGuestToken();
  if (!activeJwt) return null;
  const userId = tokenSubStrict(activeJwt);
  const scope = tokenScopeStrict(activeJwt);
  if (!userId || !scope) return null;
  return { userId, scope, baseKey: `${url}|${scope}|${userId}` };
}

function boardCacheKey(id: CacheIdentity): string {
  return `${id.baseKey}|board:v${CACHE_SCHEMA_VERSION}`;
}

function queueCacheKey(id: CacheIdentity): string {
  return `${id.baseKey}|out`;
}

function legacyBoardKey(id: CacheIdentity): string {
  return `${url}:${id.userId}`;
}

function legacyQueueKey(id: CacheIdentity): string {
  return `${url}:${id.userId}out`;
}

function isValidQueueEntry(x: unknown): x is QueueEntry {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const e = x as { key?: unknown; body?: unknown };
  if (typeof e.key !== "string" || !e.key.trim()) return false;
  if (!e.body || typeof e.body !== "object" || Array.isArray(e.body)) {
    return false;
  }
  const b = e.body as { op?: unknown; version?: unknown };
  return (
    typeof b.op === "string" &&
    b.op.length > 0 &&
    typeof b.version === "number" &&
    Number.isFinite(b.version)
  );
}

function isEnvelope(raw: unknown): raw is CachedBoardEnvelope {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return "schemaVersion" in obj && "board" in obj;
}

export const cache = () => currentCacheIdentity()?.baseKey || "";
export type QueueEntry = { body: Action; key: string };

export async function queue(): Promise<QueueEntry[]> {
  const id = currentCacheIdentity();
  if (!id) return [];
  try {
    const raw = await get<unknown>(queueCacheKey(id));
    if (Array.isArray(raw)) {
      return raw.filter(isValidQueueEntry);
    }
    if (raw === undefined) {
      const legacy = await get<unknown>(legacyQueueKey(id));
      if (Array.isArray(legacy)) {
        const valid = legacy.filter(isValidQueueEntry);
        if (valid.length > 0) {
          await set(queueCacheKey(id), valid);
        }
        await del(legacyQueueKey(id));
        return valid;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export async function enqueue(x: QueueEntry): Promise<void> {
  const id = currentCacheIdentity();
  if (!id || !isValidQueueEntry(x)) return;
  try {
    await update(queueCacheKey(id), (a) => {
      const list = Array.isArray(a) ? a.filter(isValidQueueEntry) : [];
      return [...list, x];
    });
  } catch {
    // Non-fatal IndexedDB failure.
  }
}

export async function remove(key: string): Promise<void> {
  const id = currentCacheIdentity();
  if (!id) return;
  try {
    await update(queueCacheKey(id), (a) => {
      const list = Array.isArray(a) ? a.filter(isValidQueueEntry) : [];
      return list.filter((x) => x.key !== key);
    });
  } catch {
    // Non-fatal IndexedDB failure.
  }
}

export async function save(b: Board): Promise<void> {
  const id = currentCacheIdentity();
  if (!id) return;
  const normalized = normalizeBoard(b);
  if (!normalized || normalized.person.scope !== id.scope) return;
  const key = boardCacheKey(id);
  try {
    const existing = await get<unknown>(key);
    if (isEnvelope(existing) && existing.schemaVersion === CACHE_SCHEMA_VERSION) {
      if (existing.userId === id.userId && existing.scope === id.scope) {
        const prevBoard = normalizeBoard(existing.board);
        if (prevBoard && prevBoard.state.version > normalized.state.version) {
          return;
        }
      }
    }
    const envelope: CachedBoardEnvelope = {
      schemaVersion: CACHE_SCHEMA_VERSION,
      savedAt: Date.now(),
      userId: id.userId,
      scope: id.scope,
      board: normalized,
    };
    await set(key, envelope);
  } catch {
    // Non-fatal (e.g. QuotaExceededError or private mode).
  }
}

export async function savedWithMeta(): Promise<{
  board: Board;
  savedAt: number;
} | null> {
  const id = currentCacheIdentity();
  if (!id) return null;
  const key = boardCacheKey(id);
  try {
    const raw = await get<unknown>(key);
    if (raw !== undefined) {
      if (isEnvelope(raw)) {
        if (
          raw.schemaVersion !== CACHE_SCHEMA_VERSION ||
          raw.userId !== id.userId ||
          raw.scope !== id.scope ||
          typeof raw.savedAt !== "number" ||
          !Number.isFinite(raw.savedAt)
        ) {
          await del(key);
          return null;
        }
        const board = normalizeBoard(raw.board);
        if (!board || board.person.scope !== id.scope) {
          await del(key);
          return null;
        }
        return { board, savedAt: raw.savedAt };
      }
      const migrated = normalizeBoard(raw);
      if (!migrated || migrated.person.scope !== id.scope) {
        await del(key);
        return null;
      }
      const savedAt = Date.now();
      await set(key, {
        schemaVersion: CACHE_SCHEMA_VERSION,
        savedAt,
        userId: id.userId,
        scope: id.scope,
        board: migrated,
      } satisfies CachedBoardEnvelope);
      return { board: migrated, savedAt };
    }

    const legacyKey = legacyBoardKey(id);
    const legacy = await get<unknown>(legacyKey);
    if (legacy === undefined) return null;
    const migrated = normalizeBoard(legacy);
    if (!migrated || migrated.person.scope !== id.scope) {
      await del(legacyKey);
      return null;
    }
    const savedAt = Date.now();
    await set(key, {
      schemaVersion: CACHE_SCHEMA_VERSION,
      savedAt,
      userId: id.userId,
      scope: id.scope,
      board: migrated,
    } satisfies CachedBoardEnvelope);
    await del(legacyKey);
    return { board: migrated, savedAt };
  } catch {
    return null;
  }
}

export async function saved(): Promise<Board | null> {
  const res = await savedWithMeta();
  return res ? res.board : null;
}

export async function clearBoardCache(): Promise<void> {
  const id = currentCacheIdentity();
  if (!id) return;
  try {
    await del(boardCacheKey(id));
    await del(legacyBoardKey(id));
  } catch {
    // Non-fatal IndexedDB failure.
  }
}

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function upload(
  file: File,
  opts: { kind: "lot" | "delivery"; site?: string; claim?: string },
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw makeApiError(422, "Please select a JPEG, PNG, or WebP image");
  }
  if (file.size > 5242880) {
    throw makeApiError(422, "Image must be under 5 MB");
  }
  const canvas = document.createElement("canvas");
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw makeApiError(422, "Could not prepare image for upload");
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    img.close?.();
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not encode image"))),
      "image/jpeg",
      0.82,
    ),
  );
  const r = await api<{
    key: string;
    photoId: string;
    url: string;
    expiresIn: number;
  }>("/api/uploads/presign", {
    kind: opts.kind,
    ...(opts.site ? { site: opts.site } : {}),
    ...(opts.claim ? { claim: opts.claim } : {}),
    size: blob.size,
    contentType: "image/jpeg",
  });
  const put = await fetch(r.url, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
    signal: AbortSignal.timeout(30000),
  });
  if (!put.ok) {
    throw makeApiError(put.status, "Photo upload failed");
  }
  return r.key;
}

export async function fetchPhotoUrl(key: string): Promise<string> {
  const r = await api<{ url: string; expiresIn: number }>("/api/uploads/view", {
    key,
  });
  return r.url;
}
