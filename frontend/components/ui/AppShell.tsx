import React, { useEffect, useState } from "react";
import {
  ChevronRight,
  Languages,
  LogOut,
  MapPin,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Snowflake,
  X,
} from "lucide-react";
import type { Person } from "../../../packages/shared";
import { local, logout, peekIsGuest } from "../../api";
import { useI18n } from "../../i18n/context";
import { ROLE_I18N, translateLookup } from "../../i18n/glossary";
import { StatusBadge } from "./Primitives";
import { ThemeToggleButton } from "./ThemeToggle";
import { useTheme } from "./useTheme";

export type NavGroupKey = "ops" | "planning" | "admin";

export type NavRouteDef = {
  key: string;
  path: string;
  label: string;
  hi: string;
  group: NavGroupKey;
  icon: React.ComponentType;
};

const GROUP_LABELS: Record<NavGroupKey, { en: string; hi: string }> = {
  ops: { en: "Operations", hi: "संचालन" },
  planning: { en: "Planning & Risk", hi: "योजना व जोखिम" },
  admin: { en: "Administration", hi: "प्रशासन" },
};

export function AppShell({
  routes,
  allowed,
  routeKey,
  onNavigate,
  person,
  assignedSiteCount,
  activeRunCount,
  hi: hiProp,
  onToggleHi,
  online,
  lowTempC,
  lowTempSource,
  children,
}: {
  routes: readonly NavRouteDef[];
  allowed: Record<string, boolean>;
  routeKey: string;
  onNavigate: (key: string) => void;
  person: Person;
  assignedSiteCount: number;
  activeRunCount: number;
  hi?: boolean;
  onToggleHi?: () => void;
  online: boolean;
  lowTempC?: number | null;
  lowTempSource?: "open-meteo" | "legacy" | "sample";
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  const i18n = useI18n();
  const isHi = hiProp !== undefined ? hiProp : i18n.hi;
  const effLang = isHi ? "hi" : "en";
  const t = (en: string, hiText: string) => (isHi ? hiText : en);
  const handleToggleLang = onToggleHi ?? i18n.toggleLang;
  const displayRole = translateLookup(ROLE_I18N, person.role, effLang) || person.role;

  const visibleRoutes = routes.filter((r) => allowed[r.key]);
  const current = routes.find((r) => r.key === routeKey) || routes[0];
  const guestSession = peekIsGuest();
  const scopeLabel = local ? t("South Delhi", "दक्षिण दिल्ली") : person.scope;
  const userName = person.displayName || person.id;

  const groups: NavGroupKey[] = ["ops", "planning", "admin"];
  const mobileRoutes = visibleRoutes.slice(0, 4);

  const navigate = (key: string) => {
    setMenuOpen(false);
    onNavigate(key);
  };

  return (
    <div className="app-shell">
      {menuOpen && (
        <div
          className="drawer-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside
        className={`app-sidebar${menuOpen ? " open" : ""}${collapsed ? " collapsed" : ""}`}
        aria-label={t("Primary navigation", "मुख्य नेविगेशन")}
      >
        <div className="sidebar-head">
          <div className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <Snowflake />
            </span>
            <span className="brand-copy">
              <span>{t("Blanket Run", "ब्लैंकेट रन")}</span>
              <small>{local ? t("Local Relief Demo", "स्थानीय राहत डेमो") : scopeLabel}</small>
            </span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            aria-label={collapsed ? t("Expand sidebar", "साइडबार फैलाएं") : t("Collapse sidebar", "साइडबार समेटें")}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label={t("Close menu", "मेनू बंद करें")}
            onClick={() => setMenuOpen(false)}
          >
            <X />
          </button>
        </div>

        <div className="sidebar-scope" title={scopeLabel}>
          <span className="sidebar-scope-dot" aria-hidden="true" />
          <span>{scopeLabel}</span>
        </div>

        <nav className="sidebar-nav">
          {groups.map((g) => {
            const items = visibleRoutes.filter((r) => r.group === g);
            if (!items.length) return null;
            return (
              <div className="nav-group" key={g}>
                <span className="nav-group-label">
                  {isHi ? GROUP_LABELS[g].hi : GROUP_LABELS[g].en}
                </span>
                {items.map((r) => {
                  const Icon = r.icon;
                  const active = routeKey === r.key;
                  return (
                    <button
                      type="button"
                      key={r.key}
                      className={`nav-item${active ? " active" : ""}`}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? (isHi ? r.hi : r.label) : undefined}
                      onClick={() => navigate(r.key)}
                    >
                      <Icon />
                      <span className="nav-label">{isHi ? r.hi : r.label}</span>
                      {r.key === "route" && activeRunCount > 0 && (
                        <em className="nav-badge">{activeRunCount}</em>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <ThemeToggleButton
            theme={theme}
            onToggle={toggleTheme}
            className="nav-item"
            labelLight={t("Light mode", "लाइट मोड")}
            labelDark={t("Dark mode", "डार्क मोड")}
          />
          <button
            type="button"
            className="nav-item"
            title={isHi ? "Switch to English" : "हिन्दी में बदलें"}
            onClick={handleToggleLang}
          >
            <Languages />
            <span className="nav-label">{isHi ? "English" : "हिन्दी"}</span>
          </button>
          <button
            type="button"
            className="nav-item"
            onClick={logout}
            title={local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}
          >
            <LogOut />
            <span className="nav-label">
              {local ? t("Switch profile", "प्रोफ़ाइल बदलें") : t("Sign out", "साइन आउट")}
            </span>
          </button>
          <div className="sidebar-user">
            <span className="avatar-pill" aria-hidden="true">
              {userName[0]?.toUpperCase() || "U"}
            </span>
            <div className="sidebar-user-meta">
              <b>{userName}</b>
              <small>
                {local
                  ? displayRole
                  : guestSession
                    ? t("Guest sandbox", "अतिथि डेमो")
                    : displayRole}
                {assignedSiteCount > 0
                  ? isHi
                    ? ` · ${assignedSiteCount} स्थल`
                    : ` · ${assignedSiteCount} site${assignedSiteCount === 1 ? "" : "s"}`
                  : ""}
              </small>
            </div>
          </div>
        </div>
      </aside>

      <div className={`app-main${collapsed ? " sidebar-collapsed" : ""}`}>
        <header className="app-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-btn"
              aria-label={t("Toggle menu", "मेनू खोलें या बंद करें")}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu />
            </button>
            <div className="crumb">
              <MapPin aria-hidden="true" />
              <span className="crumb-scope">{scopeLabel}</span>
              <ChevronRight className="crumb-scope" aria-hidden="true" />
              <b>{isHi ? current.hi : current.label}</b>
              <span className="topbar-role-badge">
                <StatusBadge label={displayRole} tone={person.role} />
              </span>
              {person.status && person.status !== "active" && (
                <StatusBadge label={person.status} />
              )}
            </div>
          </div>

          <div className="topbar-right">
            {lowTempC != null && (
              <span className="wx-top-chip">
                <Snowflake aria-hidden="true" />
                <span>
                  {lowTempC}°C {online ? t("low", "न्यूनतम") : t("sample", "नमूना")}
                </span>
                {lowTempSource === "open-meteo" && (
                  <a
                    className="wx-top-src"
                    href="https://open-meteo.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t("Weather data by Open-Meteo.com", "Open-Meteo.com से मौसम डेटा")}
                  >
                    Open-Meteo
                  </a>
                )}
              </span>
            )}
            <ThemeToggleButton theme={theme} onToggle={toggleTheme} compact />
            <StatusBadge
              label={online ? t("Live", "लाइव") : t("Offline", "ऑफ़लाइन")}
              tone={online ? "Live" : "Offline"}
            />
          </div>
        </header>

        <main className="app-content">{children}</main>
      </div>

      <nav className="mobile-bottom-nav" aria-label={t("Quick navigation", "त्वरित नेविगेशन")}>
        {mobileRoutes.map((r) => {
          const Icon = r.icon;
          const active = routeKey === r.key;
          return (
            <button
              type="button"
              key={r.key}
              className={`mobile-nav-btn${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(r.key)}
            >
              <Icon />
              <span>{isHi ? r.hi : r.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
