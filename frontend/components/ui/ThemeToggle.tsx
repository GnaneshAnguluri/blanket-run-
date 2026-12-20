import React from "react";
import { Moon, Sun } from "lucide-react";
import type { ThemeMode } from "./useTheme";

export function ThemeToggleButton({
  theme,
  onToggle,
  compact,
  className = "",
  labelLight = "Light mode",
  labelDark = "Dark mode",
}: {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
  className?: string;
  labelLight?: string;
  labelDark?: string;
}) {
  const isDark = theme === "dark";
  const nextLabel = isDark ? labelLight : labelDark;
  const aria = isDark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button
      type="button"
      className={compact ? `theme-toggle-btn ${className}`.trim() : className}
      aria-label={aria}
      aria-pressed={isDark}
      title={aria}
      onClick={onToggle}
    >
      {isDark ? <Sun /> : <Moon />}
      {!compact && <span className="nav-label">{nextLabel}</span>}
    </button>
  );
}
