import React from "react";
import { Moon, Sun } from "lucide-react";
import { useI18n } from "../../i18n/context";
import type { ThemeMode } from "./useTheme";

export function ThemeToggleButton({
  theme,
  onToggle,
  compact,
  className = "",
  labelLight,
  labelDark,
}: {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
  className?: string;
  labelLight?: string;
  labelDark?: string;
}) {
  const { t } = useI18n();
  const isDark = theme === "dark";
  const resolvedLight = labelLight ?? t("Light mode", "लाइट मोड");
  const resolvedDark = labelDark ?? t("Dark mode", "डार्क मोड");
  const nextLabel = isDark ? resolvedLight : resolvedDark;
  const aria = isDark
    ? t("Switch to light mode", "लाइट मोड में बदलें")
    : t("Switch to dark mode", "डार्क मोड में बदलें");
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
