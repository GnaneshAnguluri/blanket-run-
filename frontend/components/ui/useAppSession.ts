import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Action,
  type ActionResponse,
  type Board,
  api,
  enqueue,
  local,
  login,
  queue,
  remove,
  save,
  saved,
  upload,
} from "../../api";
import type { InviteNotice } from "../AdminViews";

export function useAppSession(t: (a: string, b: string) => string) {
  const [board, setBoard] = useState<Board>();
  const [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState("");
  const [pinNotice, setPinNotice] = useState<{ pin: string; label: string } | null>(null);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const [auth, setAuth] = useState(() => {
    if (!local) return false;
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p !== "/" && p !== "/home" && p !== "/welcome" && p !== "/login" && p !== "/signin" && p !== "/signup" && p !== "/invite";
  });
  const [authError, setAuthError] = useState("");
  const [accessBanner, setAccessBanner] = useState("");
  const [pending, setPending] = useState<Awaited<ReturnType<typeof queue>>>([]);
  const [conflict, setConflict] = useState("");
  const [busy, setBusy] = useState(false);

  const draining = useRef(false);
  const pausedConflict = useRef("");
  const boardRef = useRef<Board | undefined>(undefined);
  boardRef.current = board;

  useEffect(() => {
    if (!message) return;
    const delay = /error|fail|denied|could not|invalid|wrong|conflict|offline/i.test(message) ? 9000 : 4000;
    const timer = window.setTimeout(() => setMessage(""), delay);
    return () => clearTimeout(timer);
  }, [message]);

  const refresh = useCallback(async (forceRetry = false) => {
    if (draining.current) return;
    draining.current = true;
    try {
      const list = await queue();
      setPending(list);
      if (!navigator.onLine) {
        setOnline(false);
        return;
      }
      if (forceRetry) {
        pausedConflict.current = "";
        setConflict("");
      }
      if (!pausedConflict.current) {
        for (const entry of list) {
          try {
            await api<ActionResponse>("/api/action", entry.body, entry.key);
            await remove(entry.key);
            pausedConflict.current = "";
            setConflict("");
          } catch (e: any) {
            if (!e.status) throw e;
            if (e.status === 401) { setAuth(false); return; }
            pausedConflict.current = e.message || "Queued action rejected";
            setConflict(pausedConflict.current);
            if (e.status === 403) setAccessBanner(e.message || "Access denied");
            setOnline(true);
            break;
          }
        }
      }
      setPending(await queue());
      const data = await api<Board>("/api/dashboard");
      setOnline(true);
      setAuthError("");
      setAccessBanner("");
      setBoard(data);
      await save(data);
    } catch (e: any) {
      if (!e.status || !navigator.onLine) {
        setOnline(false);
        if (!boardRef.current) setMessage(e.message || "Offline");
      } else {
        setOnline(true);
        if (e.status === 401) setAuth(false);
        else if (e.status === 403) {
          const msg = e.message || "Account access is restricted or suspended.";
          if (!boardRef.current) setAuthError(msg); else setAccessBanner(msg);
        } else if (!boardRef.current) setMessage(e.message || "Could not load workspace");
      }
    } finally {
      draining.current = false;
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      if (!local && location.pathname.startsWith("/app")) {
        login("", "", "").then(() => setAuth(true)).catch(() => {});
      }
      return;
    }
    saved().then((x) => x && setBoard((b) => b || x));
    refresh();
    const timer = setInterval(() => {
      if (!document.hidden) refresh(false);
    }, 5000);
    const onVisibility = () => {
      if (!document.hidden) refresh(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    let socket: WebSocket | undefined;
    let reconnect: number | undefined;
    let attempt = 0;
    let closed = false;
    const connect = async () => {
      if (!import.meta.env.VITE_WS_URL || local || closed) return;
      const retry = () => {
        if (closed) return;
        const base = Math.min(60000, 2000 * 2 ** attempt);
        attempt = Math.min(attempt + 1, 6);
        const delay = Math.round(base * (0.75 + Math.random() * 0.5));
        reconnect = window.setTimeout(connect, delay);
      };
      try {
        const { ticket } = await api<{ ticket: string }>("/api/socket");
        if (closed) return;
        socket = new WebSocket(import.meta.env.VITE_WS_URL + "?ticket=" + encodeURIComponent(ticket));
        socket.onopen = () => { attempt = 0; };
        socket.onmessage = () => refresh(false);
        socket.onerror = () => { socket?.close(); };
        socket.onclose = retry;
      } catch {
        retry();
      }
    };
    connect();
    const onNet = () => refresh(false);
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      closed = true;
      clearInterval(timer);
      clearTimeout(reconnect);
      socket?.close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
    };
  }, [auth, refresh]);

  const submit = useCallback(
    async (op: string, fields: Record<string, unknown> = {}, form?: HTMLFormElement): Promise<boolean> => {
      const cur = boardRef.current;
      if (!cur || busy) return false;
      setBusy(true);
      setMessage("");
      const body: Action = { ...fields, op, version: cur.state.version };
      const key = crypto.randomUUID();
      try {
        if (fields.photo instanceof File) {
          delete body.photo;
          if (fields.photo.size > 0) {
            if (!navigator.onLine || !online) throw new Error("Reconnect before uploading a photo.");
            body.photo = await upload(fields.photo, {
              kind: op === "intake" ? "lot" : "delivery",
              site: typeof fields.site === "string" ? fields.site : undefined,
              claim: typeof fields.claim === "string" ? fields.claim : undefined,
            });
          }
        }
        if (!navigator.onLine || !online) {
          if (!["intake", "pickup", "transit", "release"].includes(op)) {
            throw new Error("Reconnect before performing this action.");
          }
          await enqueue({ body, key });
          setPending(await queue());
          setMessage("Queued offline - Sync pending");
        } else {
          const r = await api<ActionResponse>(op === "claim" ? "/api/claims" : "/api/action", body, key);
          if (r.pin) {
            setPinNotice({
              pin: r.pin,
              label: op === "rotate"
                ? "New handover PIN generated. Save now."
                : "Handover PIN created. Save now. Rotate if lost.",
            });
            setMessage("Changes saved");
          } else if (r.inviteToken) {
            setInviteNotice({
              token: r.inviteToken,
              role: String(fields.role || r.invitation?.role || "volunteer"),
              email: String(fields.email || r.invitation?.email || ""),
              status: String(r.invitation?.status || "approved"),
            });
            setMessage("Invitation created - copy token now");
          } else if (op === "claim") {
            setMessage("Pickup reserved - Open My route to continue");
          } else {
            setMessage(t("Changes saved", "सहेजा गया"));
          }
          await refresh(false);
        }
        form?.reset();
        return true;
      } catch (e: any) {
        if (e.status === 403) setAccessBanner(e.message || "Permission denied");
        setMessage(e.message || "Could not complete action");
        if (e.status === 409) await refresh(false);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [busy, online, refresh, t],
  );

  const discardFirstPending = useCallback(async () => {
    const list = await queue();
    if (!list[0]) return;
    if (!window.confirm(t("Discard the first queued offline action? This cannot be undone.", "क्या पहली ऑफ़लाइन कतारबद्ध कार्रवाई हटाएँ? इसे पूर्ववत नहीं किया जा सकता।"))) {
      return;
    }
    await remove(list[0].key);
    pausedConflict.current = "";
    setConflict("");
    await refresh(true);
  }, [refresh, t]);

  return {
    board, online, message, setMessage, pinNotice, setPinNotice,
    inviteNotice, setInviteNotice, auth, setAuth, authError, setAuthError,
    accessBanner, setAccessBanner, pending, conflict, busy,
    refresh, submit, discardFirstPending,
  };
}
