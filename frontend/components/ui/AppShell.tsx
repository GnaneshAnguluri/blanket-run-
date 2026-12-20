import React, { useState } from "react";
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
import { isGuest, local, logout } from "../../api";
import { roleLabel } from "./FormFields";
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
  hi,
  onToggleHi,
  online,
  lowTempC,
  children,
}: {
  routes: readonly NavRouteDef[];
  allowed: Record<string, boolean>;
  routeKey: string;
  onNavigate: (key: string) => void;
  person: Person;
  assignedSiteCount: number;
  activeRunCount: number;
  hi: boolean;
  onToggleHi: () => void;
  online: boolean;
  lowTempC?: number | null;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { theme, toggleTheme } = useTheme();

  const visibleRoutes = routes.filter((r) => allowed[r.key]);
  const current = routes.find((r) => r.key === routeKey) || routes[0];
  const scopeLabel = local ? "South Delhi" : person.scope;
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
        aria-label="Primary navigation"
      >
        <div className="sidebar-head">
          <div className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <Snowflake />
            </span>
            <span className="brand-copy">
              <span>Blanket Run</span>
              <small>{local ? "Local Relief Demo" : scopeLabel}</small>
            </span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close menu"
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
                  {hi ? GROUP_LABELS[g].hi : GROUP_LABELS[g].en}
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
                      title={collapsed ? (hi ? r.hi : r.label) : undefined}
                      onClick={() => navigate(r.key)}
                    >
                      <Icon />
                      <span className="nav-label">{hi ? r.hi : r.label}</span>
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
            labelLight={hi ? "लाइट मोड" : "Light mode"}
            labelDark={hi ? "डार्क मोड" : "Dark mode"}
          />
          <button
            type="button"
            className="nav-item"
            title={hi ? "Switch to English" : "Switch to Hindi"}
            onClick={onToggleHi}
          >
            <Languages />
            <span className="nav-label">{hi ? "English" : "हिन्दी"}</span>
          </button>
          <button
            type="button"
            className="nav-item"
            onClick={logout}
            title={local ? "Switch profile" : "Sign out"}
          >
            <LogOut />
            <span className="nav-label">
              {local ? (hi ? "प्रोफ़ाइल बदलें" : "Switch profile") : hi ? "साइन आउट" : "Sign out"}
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
                  ? roleLabel[person.role] || person.role
                  : isGuest()
                    ? "Guest sandbox"
                    : roleLabel[person.role] || person.role}
                {assignedSiteCount > 0
                  ? ` · ${assignedSiteCount} site${assignedSiteCount === 1 ? "" : "s"}`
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
              aria-label="Toggle menu"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Menu />
            </button>
            <div className="crumb">
              <MapPin aria-hidden="true" />
              <span className="crumb-scope">{scopeLabel}</span>
              <ChevronRight className="crumb-scope" aria-hidden="true" />
              <b>{hi ? current.hi : current.label}</b>
              <span className="topbar-role-badge">
                <StatusBadge
                  label={roleLabel[person.role] || person.role}
                  tone={person.role}
                />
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
                  {lowTempC}°C {online ? "low" : "sample"}
                </span>
                <a
                  className="wx-top-src"
                  href="https://open-meteo.com/"
                  target="_blank"
                  rel="noreferrer"
                  title="Weather data by Open-Meteo.com"
                >
                  Open-Meteo
                </a>
              </span>
            )}
            <ThemeToggleButton
              theme={theme}
              onToggle={toggleTheme}
              compact
            />
            <StatusBadge
              label={online ? (hi ? "लाइव" : "Live") : hi ? "ऑफ़लाइन" : "Offline"}
              tone={online ? "Live" : "Offline"}
            />
          </div>
        </header>

        <main className="app-content">{children}</main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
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
              <span>{hi ? r.hi : r.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
