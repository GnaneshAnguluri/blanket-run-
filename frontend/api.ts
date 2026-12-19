import { get, set, update } from "idb-keyval";
import type { State, Person } from "../packages/shared";
const env = import.meta.env;
export const url = env.VITE_API_URL?.replace(/\/$/, "") || "";
export const local = !url && env.DEV;
export const username = sessionStorage.user || "Karthik";
let token = "";
function tokenPayload(jwt: string): Record<string, any> | undefined {
  try {
    const part = jwt.split(".")[1];
    if (!part) return undefined;
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return undefined;
  }
}
function activeGuestToken() {
  const saved = sessionStorage.guestToken || "";
  const exp = Number(tokenPayload(saved)?.exp || 0);
  if (saved && exp > Math.floor(Date.now() / 1000) + 60) return saved;
  delete sessionStorage.guestToken;
  return "";
}
export const isGuest = () => !local && !!activeGuestToken();
export async function guestLogin() {
  if (!url) throw Error("API URL not configured");
  const res = await fetch(url + "/api/guest", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!res.ok || !data.idToken)
    throw Error(data.message || "Guest demo unavailable");
  sessionStorage.guestToken = data.idToken;
  token = data.idToken;
}
export async function signup(payload: {
  username: string;
  email: string;
  password: string;
  orgId: string;
  cityCode: string;
}) {
  if (!url) throw Error("API URL not configured");
  const res = await fetch(url + "/api/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.message || "Could not create account");
  return data;
}
export async function login(
  name: string,
  password: string,
  newPassword: string,
) {
  if (local) {
    sessionStorage.user = name;
    location.href = "/";
    return;
  }
  const { Amplify } = await import("aws-amplify");
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: env.VITE_POOL_ID,
        userPoolClientId: env.VITE_CLIENT_ID,
      },
    },
  });
  const auth = await import("aws-amplify/auth");
  if (name) {
    delete sessionStorage.guestToken;
    const r = await auth.signIn({ username: name, password });
    if (
      r.nextStep.signInStep === "CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED"
    ) {
      if (!newPassword) throw Error("Enter a permanent password too");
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
  if (!token) throw Error("Please sign in");
}
export async function logout() {
  const wasGuest = isGuest();
  delete sessionStorage.guestToken;
  token = "";
  if (!local && !wasGuest)
    await (await import("aws-amplify/auth")).signOut();
  location.href = "/login";
}
export type Action = Record<string, unknown> & { op: string; version: number };
export type Board = { state: State; person: Person };
export async function api(
  path = "/api/dashboard",
  body?: Record<string, unknown>,
  key = crypto.randomUUID() as string,
  lab = "",
  who = username,
) {
  if (!local && !url) throw Error("Set VITE_API_URL or run npm run dev");
  if (!local)
    token =
      activeGuestToken() ||
      (
        await (await import("aws-amplify/auth")).fetchAuthSession()
      ).tokens?.idToken?.toString() ||
      "";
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
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(Error(data.message || "Refresh and retry"), {
      status: res.status,
    });
  return data;
}
function tokenSub(jwt: string) {
  return String(tokenPayload(jwt)?.sub || "anon");
}
export const cache = () => url + ":" + (local ? username : tokenSub(token));
type Entry = { body: Action; key: string };
export const queue = (): Promise<Entry[]> =>
  get(cache() + "out").then((x) => x || []);
export const enqueue = (x: Entry) =>
  update(cache() + "out", (a) => [...(a || []), x]);
export const remove = (key: string) =>
  update(cache() + "out", (a) => a.filter((x: Entry) => x.key !== key));
export const save = (b: Board) => set(cache(), b);
export const saved = () => get<Board>(cache());
export async function upload(file: File) {
  if (!file.type.startsWith("image/"))
    throw Error("Please select an image file");
  if (file.size > 5242880) throw Error("Image must be under 5 MB");
  const canvas = document.createElement("canvas"),
    img = await createImageBitmap(file);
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
      (b) => (b ? resolve(b) : reject(Error("Could not encode image"))),
      "image/jpeg",
      0.82,
    ),
  );
  const r = await api("/api/uploads/presign", { size: blob.size });
  const put = await fetch(r.url, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
  });
  if (!put.ok) throw Error("Photo upload failed");
  return r.key;
}
