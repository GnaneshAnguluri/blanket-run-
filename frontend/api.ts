import { get, set, update } from "idb-keyval";
import type {
  Invitation,
  InviteStatus,
  MatchResult,
  Person,
  Role,
  Site,
  State,
  UserRecord,
} from "../packages/shared";
import type {
  OrgWeatherSummary,
  WeatherConfig,
  WeatherRefreshSummary,
} from "../packages/weather-types";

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
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return undefined;
  }
}

function activeGuestToken(): string {
  const saved = sessionStorage.guestToken || "";
  const exp = Number(tokenPayload(saved)?.exp || 0);
  if (saved && exp > Math.floor(Date.now() / 1000) + 60) return saved;
  delete sessionStorage.guestToken;
  return "";
}

export const isGuest = () => !local && !!activeGuestToken();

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

export async function fetchPublicCentres(): Promise<PublicCollectionCentre[]> {
  const res = await fetch(publicBase() + "/api/public/centres", {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = await parseJsonResponse(res);
  if (!res.ok) {
    throw makeApiError(
      res.status,
      String(data.message || "Could not load collection centres"),
    );
  }
  return Array.isArray(data.centres)
    ? (data.centres as PublicCollectionCentre[])
    : [];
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
    location.href = "/app";
    return;
  }
  await ensureAmplifyConfigured();
  const auth = await import("aws-amplify/auth");
  if (name) {
    delete sessionStorage.guestToken;
    const r = await auth.signIn({ username: name, password });
    if (
      r.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED"
    ) {
      if (!newPassword) throw new Error("Enter a permanent password too");
      await auth.confirmSignIn({ challengeResponse: newPassword });
    }
  } else {
    const guest = activeGuestToken();
    if (guest) {
      token = guest;
      return;
    }
  }
  token = (await auth.fetchAuthSession()).tokens?.idToken?.toString() || "";
  if (!token) throw new Error("Please sign in");
}

export async function logout(): Promise<void> {
  const wasGuest = isGuest();
  delete sessionStorage.guestToken;
  token = "";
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
    token =
      activeGuestToken() ||
      (
        await (await import("aws-amplify/auth")).fetchAuthSession()
      ).tokens?.idToken?.toString() ||
      "";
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

function tokenSub(jwt: string): string {
  return String(tokenPayload(jwt)?.sub || "anon");
}

export const cache = () => url + ":" + (local ? username : tokenSub(token));
export type QueueEntry = { body: Action; key: string };

export const queue = (): Promise<QueueEntry[]> =>
  get(cache() + "out").then((x) => x || []);
export const enqueue = (x: QueueEntry) =>
  update(cache() + "out", (a) => [...(a || []), x]);
export const remove = (key: string) =>
  update(cache() + "out", (a) =>
    (a || []).filter((x: QueueEntry) => x.key !== key),
  );
export const save = (b: Board) => set(cache(), b);
export const saved = () => get<Board>(cache());

export async function upload(
  file: File,
  opts: { kind: "lot" | "delivery"; site?: string; claim?: string },
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw makeApiError(422, "Please select an image file");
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
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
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
