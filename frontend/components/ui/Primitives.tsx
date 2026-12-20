import React from "react";
import { AlertCircle, Search } from "lucide-react";
import { useI18n } from "../../i18n/context";

export function StatusBadge({
  label,
  tone,
}: {
  label: string;
  tone?: string;
}) {
  const { statusName } = useI18n();
  const key = (tone ?? label)
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, "");
  return <span className={"chip " + key}>{statusName(label)}</span>;
}

export const Chip = StatusBadge;

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row no-print">{actions}</div>}
    </div>
  );
}

export function MetricSummary({
  icon: Icon,
  label,
  value,
  sublabel,
  tone = "neutral",
}: {
  icon: React.ComponentType;
  label: string;
  value: string | number;
  sublabel?: string;
  tone?: "neutral" | "primary" | "secondary" | "success" | "warning" | "critical";
}) {
  return (
    <div className="metric-card">
      <div className="metric-head">
        <span>{label}</span>
        <span className={`metric-icon tone-${tone}`} aria-hidden="true">
          <Icon />
        </span>
      </div>
      <div className="metric-value">
        <strong>{value}</strong>
        {sublabel && <small>{sublabel}</small>}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <b>{title}</b>
      {description && <p>{description}</p>}
      {action && <div className="row mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="warning" role="alert">
      <div className="between">
        <span className="row">
          <AlertCircle />
          <span>{message}</span>
        </span>
        {onRetry && (
          <button type="button" className="sm" onClick={onRetry}>
            {t("Retry", "पुनः प्रयास करें")}
          </button>
        )}
      </div>
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="stack-sm" aria-busy="true" aria-label={t("Loading", "लोड हो रहा है")}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="skeleton"
          style={{ width: i === rows - 1 ? "65%" : "100%" }}
        />
      ))}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const { t } = useI18n();
  const resolvedPlaceholder = placeholder ?? t("Search...", "खोजें...");
  return (
    <div className="search-input-wrap">
      <Search aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={resolvedPlaceholder}
        aria-label={ariaLabel || resolvedPlaceholder}
      />
    </div>
  );
}

export function FilterBar({ children }: { children: React.ReactNode }) {
  return <div className="filter-bar no-print">{children}</div>;
}
