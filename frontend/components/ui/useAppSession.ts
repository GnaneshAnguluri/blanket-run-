import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Action, type ActionResponse, type Board, type QueueEntry,
  api, clearTokenCache, enqueue, local, login, queue, remove, save, savedWithMeta, upload,
} from "../../api";
import { resolveRoute } from "../../routes";
import type { InviteNotice } from "../AdminViews";

export type AuthStatus = "checking" | "authenticated" | "unauthenticated" | "error";

const safeQueue = (): Promise<QueueEntry[]> => queue().catch(() => []);
const safeEnqueue = (x: QueueEntry): Promise<void> => enqueue(x).catch(() => {});
const safeRemove = (key: string): Promise<void> => remove(key).catch(() => {});
const safeSave = (b: Board): Promise<void> => save(b).catch(() => {});
const safeSavedWithMeta = () => savedWithMeta().catch(() => null);
const ERR_RE = /error|fail|denied|could not|invalid|wrong|conflict|offline|त्रुटि|विफल|अस्वीकार|ऑफ़लाइन/i;

export function useAppSession(t: (a: string, b: string) => string) {
  const [board, setBoard] = useState<Board>();
  const [online, setOnline] = useState(navigator.onLine);
  const [message, setMessage] = useState("");
  const [pinNotice, setPinNotice] = useState<{ pin: string; label: string } | null>(null);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(() => {
    if (!local) return "checking";
    return resolveRoute(location.pathname).kind === "app" ? "authenticated" : "unauthenticated";
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessBanner, setAccessBanner] = useState("");
  const [pending, setPending] = useState<QueueEntry[]>([]);
  const [conflict, setConflict] = useState("");
  const [busy, setBusy] = useState(false);
  const [isCachedBoard, setIsCachedBoard] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const draining = useRef(false);
  const pendingRefreshRef = useRef(false);
  const pausedConflict = useRef("");
  const wsBlockedRef = useRef(false);
  const sessionEpoch = useRef(0);
  const boardRef = useRef<Board | undefined>(undefined);
  boardRef.current = board;
  const tRef = useRef(t);
  tRef.current = t;
  const auth = authStatus === "authenticated";

  const clearBoardState = useCallback(() => {
    setBoard(undefined); setIsCachedBoard(false); setLastSyncedAt(null);
  }, []);

  const expireSession = useCallback(() => {
    sessionEpoch.current += 1; wsBlockedRef.current = true; pendingRefreshRef.current = false;
    clearTokenCache(); clearBoardState(); setAuthError(null); setAccessBanner(""); setAuthStatus("unauthenticated");
  }, [clearBoardState]);

  const blockRestricted = useCallback((msg: string) => {
    wsBlockedRef.current = true; clearBoardState(); setAuthError(msg); setAccessBanner(msg); setAuthStatus("error");
  }, [clearBoardState]);

  const setAuth = useCallback((next: boolean) => {
    sessionEpoch.current += 1; pendingRefreshRef.current = false;
    if (next) { wsBlockedRef.current = false; setAuthError(null); setAuthStatus("authenticated"); }
    else { wsBlockedRef.current = true; clearBoardState(); setAuthStatus("unauthenticated"); }
  }, [clearBoardState]);

  const retryAuth = useCallback(() => {
    sessionEpoch.current += 1; pendingRefreshRef.current = false; wsBlockedRef.current = false; setAuthError(null);
    setAuthStatus(!local ? "checking" : resolveRoute(location.pathname).kind === "app" ? "authenticated" : "unauthenticated");
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), ERR_RE.test(message) ? 9000 : 4000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || local) return;
      sessionEpoch.current += 1;
      pendingRefreshRef.current = false;
      clearBoardState();
      setAuthError(null);
      setAuthStatus("checking");
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [clearBoardState]);

  useEffect(() => {
    if (local || authStatus !== "checking") return;
    const epoch = sessionEpoch.current;
    let cancelled = false;
    login("", "", "")
      .then(() => {
        if (cancelled || epoch !== sessionEpoch.current) return;
        wsBlockedRef.current = false;
        setAuthError(null);
        setAuthStatus("authenticated");
      })
      .catch((e: any) => {
        if (cancelled || epoch !== sessionEpoch.current) return;
        const tr = tRef.current;
        if (e?.status === 401) expireSession();
        else if (e?.status === 403) {
          blockRestricted(e.message || tr("Account access is restricted or suspended.", "खाते की पहुँच प्रतिबंधित या निलंबित है।"));
        } else {
          setAuthError(e?.message || tr("Could not verify your session. Check your connection and retry.", "सत्र सत्यापित नहीं हो सका। अपना कनेक्शन जाँचें और पुनः प्रयास करें।"));
          setAuthStatus("error");
        }
      });
    return () => { cancelled = true; };
  }, [authStatus, blockRestricted, expireSession]);

  const refresh = useCallback(async (forceRetry = false) => {
    if (draining.current) { pendingRefreshRef.current = true; return; }
    const epoch = sessionEpoch.current;
    const tr = tRef.current;
    draining.current = true;
    try {
      const list = await safeQueue();
      if (epoch !== sessionEpoch.current) return;
      setPending(list);
      if (!navigator.onLine) { setOnline(false); return; }
      if (forceRetry) { pausedConflict.current = ""; setConflict(""); }
      if (!pausedConflict.current) {
        for (const entry of list) {
          if (epoch !== sessionEpoch.current) return;
          try {
            await api<ActionResponse>("/api/action", entry.body, entry.key);
            await safeRemove(entry.key);
            pausedConflict.current = "";
            setConflict("");
          } catch (e: any) {
            if (epoch !== sessionEpoch.current) return;
            if (!e.status) throw e;
            if (e.status === 401) { expireSession(); return; }
            pausedConflict.current = e.message || tr("Queued action rejected", "कतारबद्ध कार्रवाई अस्वीकार कर दी गई");
            setConflict(pausedConflict.current);
            if (e.status === 403) setAccessBanner(e.message || tr("Access denied", "पहुँच अस्वीकृत"));
            setOnline(true);
            break;
          }
        }
      }
      const remaining = await safeQueue();
      if (epoch !== sessionEpoch.current) return;
      setPending(remaining);
      const data = await api<Board>("/api/dashboard");
      if (epoch !== sessionEpoch.current) return;
      wsBlockedRef.current = false;
      setOnline(true);
      setAuthError(null);
      setAccessBanner("");
      setBoard(data);
      setIsCachedBoard(false);
      setLastSyncedAt(Date.now());
      await safeSave(data);
    } catch (e: any) {
      if (epoch !== sessionEpoch.current) return;
      if (!e.status || !navigator.onLine) {
        setOnline(false);
        if (!boardRef.current) setMessage(e.message || tr("Offline", "ऑफ़लाइन"));
      } else {
        setOnline(true);
        if (e.status === 401) expireSession();
        else if (e.status === 403) {
          blockRestricted(e.message || tr("Account access is restricted or suspended.", "खाते की पहुँच प्रतिबंधित या निलंबित है।"));
        } else if (!boardRef.current) {
          setMessage(e.message || tr("Could not load workspace", "कार्यक्षेत्र लोड नहीं हो सका"));
        }
      }
    } finally {
      draining.current = false;
      if (pendingRefreshRef.current && epoch === sessionEpoch.current && !wsBlockedRef.current) {
        pendingRefreshRef.current = false;
        window.setTimeout(() => {
          if (epoch === sessionEpoch.current && !wsBlockedRef.current) void refresh(false);
        }, 0);
      }
    }
  }, [blockRestricted, expireSession]);

  useEffect(() => {
    if (!auth) return;
    const epoch = sessionEpoch.current;
    wsBlockedRef.current = false;
    void safeSavedWithMeta().then((meta) => {
      if (!meta || epoch !== sessionEpoch.current) return;
      setBoard((b) => {
        if (b) return b;
        setIsCachedBoard(true);
        setLastSyncedAt(meta.savedAt);
        return meta.board;
      });
    });
    void refresh();
    const onVisible = () => { if (!document.hidden && !wsBlockedRef.current) void refresh(false); };
    const timer = window.setInterval(onVisible, 5000);
    document.addEventListener("visibilitychange", onVisible);
    let socket: WebSocket | undefined;
    let reconnect: number | undefined;
    let attempt = 0;
    let closed = false;
    const connect = async () => {
      const wsUrl = String(import.meta.env.VITE_WS_URL || "").trim();
      if (!/^wss?:\/\//.test(wsUrl) || local || closed || wsBlockedRef.current) return;
      const retry = () => {
        if (closed || wsBlockedRef.current) return;
        const base = Math.min(60000, 2000 * 2 ** attempt);
        attempt = Math.min(attempt + 1, 6);
        reconnect = window.setTimeout(connect, Math.round(base * (0.75 + Math.random() * 0.5)));
      };
      try {
        const { ticket } = await api<{ ticket: string }>("/api/socket");
        if (closed || epoch !== sessionEpoch.current || wsBlockedRef.current) return;
        socket = new WebSocket(wsUrl + "?ticket=" + encodeURIComponent(ticket));
        socket.onopen = () => { attempt = 0; };
        socket.onmessage = () => { if (!wsBlockedRef.current) void refresh(false); };
        socket.onerror = () => { socket?.close(); };
        socket.onclose = retry;
      } catch (e: any) {
        if (e?.status === 401 || e?.status === 403 || e?.status === 404 || e?.status === 405) {
          if (e.status === 401 || e.status === 403) wsBlockedRef.current = true;
          if (e.status === 401 && epoch === sessionEpoch.current) expireSession();
          return;
        }
        retry();
      }
    };
    void connect();
    const onNet = () => { if (!wsBlockedRef.current) void refresh(false); };
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    return () => {
      closed = true; clearInterval(timer); clearTimeout(reconnect); socket?.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onNet); window.removeEventListener("offline", onNet);
    };
  }, [auth, expireSession, refresh]);

  const submit = useCallback(
    async (op: string, fields: Record<string, unknown> = {}, form?: HTMLFormElement): Promise<boolean> => {
      const cur = boardRef.current;
      if (!cur || busy) return false;
      const epoch = sessionEpoch.current;
      const tr = tRef.current;
      setBusy(true);
      setMessage("");
      const body: Action = { ...fields, op, version: cur.state.version };
      const key = crypto.randomUUID();
      try {
        if (fields.photo instanceof File) {
          delete body.photo;
          if (fields.photo.size > 0) {
            if (!navigator.onLine || !online) throw new Error(tr("Reconnect before uploading a photo.", "फ़ोटो अपलोड करने से पहले इंटरनेट से जुड़ें।"));
            body.photo = await upload(fields.photo, {
              kind: op === "intake" ? "lot" : "delivery",
              site: typeof fields.site === "string" ? fields.site : undefined,
              claim: typeof fields.claim === "string" ? fields.claim : undefined,
            });
          }
        }
        if (epoch !== sessionEpoch.current) return false;
        if (!navigator.onLine || !online) {
          if (!["intake", "pickup", "transit", "release"].includes(op)) {
            throw new Error(tr("Reconnect before performing this action.", "यह कार्रवाई करने से पहले इंटरनेट से जुड़ें।"));
          }
          await safeEnqueue({ body, key });
          if (epoch === sessionEpoch.current) {
            setPending(await safeQueue());
            setMessage(tr("Queued offline - Sync pending", "ऑफ़लाइन कतार में - सिंक लंबित है"));
          }
        } else {
          const r = await api<ActionResponse>(op === "claim" ? "/api/claims" : "/api/action", body, key);
          if (epoch !== sessionEpoch.current) return false;
          if (r.pin) {
            setPinNotice({
              pin: r.pin,
              label: op === "rotate"
                ? tr("New handover PIN generated. Save now.", "नया सुपुर्दगी पिन बनाया गया। अभी सहेजें।")
                : tr("Handover PIN created. Save now. Rotate if lost.", "सुपुर्दगी पिन बनाया गया। अभी सहेजें। खोने पर बदलें।"),
            });
            setMessage(tr("Changes saved", "सहेजा गया"));
          } else if (r.inviteToken) {
            setInviteNotice({
              token: r.inviteToken,
              role: String(fields.role || r.invitation?.role || "volunteer"),
              email: String(fields.email || r.invitation?.email || ""),
              status: String(r.invitation?.status || "approved"),
            });
            setMessage(tr("Invitation created - copy token now", "आमंत्रण बन गया - अभी टोकन कॉपी करें"));
          } else if (op === "claim") {
            setMessage(tr("Pickup reserved - Open My route to continue", "पिकअप आरक्षित - जारी रखने के लिए मेरा मार्ग खोलें"));
          } else {
            setMessage(tr("Changes saved", "सहेजा गया"));
          }
          await refresh(false);
        }
        form?.reset();
        return true;
      } catch (e: any) {
        if (epoch !== sessionEpoch.current) return false;
        if (e.status === 401) { expireSession(); return false; }
        if (e.status === 403) setAccessBanner(e.message || tr("Permission denied", "अनुमति अस्वीकृत"));
        setMessage(e.message || tr("Could not complete action", "कार्रवाई पूरी नहीं हो सकी"));
        if (e.status === 409) await refresh(false);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [busy, expireSession, online, refresh],
  );

  const discardFirstPending = useCallback(async () => {
    const tr = tRef.current;
    const list = await safeQueue();
    if (!list[0]) return;
    if (!window.confirm(tr("Discard the first queued offline action? This cannot be undone.", "क्या पहली ऑफ़लाइन कतारबद्ध कार्रवाई हटाएँ? इसे पूर्ववत नहीं किया जा सकता।"))) return;
    await safeRemove(list[0].key);
    pausedConflict.current = "";
    setConflict("");
    await refresh(true);
  }, [refresh]);

  return {
    board, online, message, setMessage, pinNotice, setPinNotice,
    inviteNotice, setInviteNotice, auth, setAuth, authStatus, authError,
    setAuthError, retryAuth, accessBanner, setAccessBanner, pending, conflict,
    busy, isCachedBoard, lastSyncedAt, refresh, submit, discardFirstPending,
  };
}
