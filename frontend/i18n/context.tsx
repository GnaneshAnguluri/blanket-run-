import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ITEM_I18N,
  ROLE_I18N,
  SIZE_I18N,
  STATUS_I18N,
  VEHICLE_I18N,
  WMO_I18N,
  translateLookup,
  type Lang,
} from "./glossary";

export type { Lang };

type I18nValue = {
  lang: Lang;
  hi: boolean;
  setLang: (next: Lang) => void;
  toggleLang: () => void;
  t: (en: string, hiText: string) => string;
  roleName: (role: string) => string;
  statusName: (status: string) => string;
  itemName: (item: string) => string;
  sizeName: (size: string) => string;
  vehicleName: (vehicle: string) => string;
  weatherCodeName: (label: string) => string;
  formatLocaleDate: (ts: number | string | null | undefined, opts?: Intl.DateTimeFormatOptions) => string;
};

function readInitialLang(): Lang {
  try {
    return localStorage.getItem("lang") === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

const I18nContext = createContext<I18nValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  useEffect(() => {
    try {
      localStorage.setItem("lang", lang);
    } catch {
      /* ignore storage errors */
    }
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => setLangState(next), []);
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === "hi" ? "en" : "hi")),
    [],
  );

  const value = useMemo<I18nValue>(() => {
    const hi = lang === "hi";
    const t = (en: string, hiText: string) => (hi ? hiText : en);
    const locale = hi ? "hi-IN" : "en-IN";
    return {
      lang,
      hi,
      setLang,
      toggleLang,
      t,
      roleName: (r) => translateLookup(ROLE_I18N, r, lang),
      statusName: (s) => translateLookup(STATUS_I18N, s, lang),
      itemName: (i) => translateLookup(ITEM_I18N, i, lang),
      sizeName: (z) => translateLookup(SIZE_I18N, z, lang),
      vehicleName: (v) => translateLookup(VEHICLE_I18N, v, lang),
      weatherCodeName: (w) => translateLookup(WMO_I18N, w, lang),
      formatLocaleDate: (ts, opts) => {
        if (ts == null) return "—";
        const d = new Date(ts);
        if (Number.isNaN(d.getTime())) return "—";
        return new Intl.DateTimeFormat(locale, opts).format(d);
      },
    };
  }, [lang, setLang, toggleLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  // Safe fallback for isolated tests or components rendered outside provider
  return {
    lang: "en",
    hi: false,
    setLang: () => undefined,
    toggleLang: () => undefined,
    t: (en) => en,
    roleName: (r) => translateLookup(ROLE_I18N, r, "en"),
    statusName: (s) => translateLookup(STATUS_I18N, s, "en"),
    itemName: (i) => translateLookup(ITEM_I18N, i, "en"),
    sizeName: (z) => translateLookup(SIZE_I18N, z, "en"),
    vehicleName: (v) => translateLookup(VEHICLE_I18N, v, "en"),
    weatherCodeName: (w) => translateLookup(WMO_I18N, w, "en"),
    formatLocaleDate: (ts, opts) =>
      ts == null ? "—" : new Intl.DateTimeFormat("en-IN", opts).format(new Date(ts)),
  };
}
