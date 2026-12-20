import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { Role, Site } from "../../../packages/shared";
import { useI18n } from "../../i18n/context";

export const clock = (n: number) =>
  new Date(n).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });

export const formatDateTime = (n: number) =>
  new Date(n).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export const values = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form));

export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;

export const roleLabel: Record<string, string> = {
  admin: "Admin",
  coordinator: "Coordinator",
  point_manager: "Point manager",
  shelter_staff: "Shelter staff",
  volunteer: "Volunteer",
};

export function siteKindForRole(role: Role): "point" | "shelter" | null {
  if (role === "point_manager") return "point";
  if (role === "shelter_staff") return "shelter";
  return null;
}

export function formatCoord(n: unknown): string {
  return typeof n === "number" && Number.isFinite(n) ? n.toFixed(4) : "—";
}

export function siteNames(
  sites: Site[] | undefined,
  ids: string[] | undefined,
  emptyLabel = "All / None",
): string {
  const safeIds = Array.isArray(ids) ? ids : [];
  if (!safeIds.length) return emptyLabel;
  const safeSites = Array.isArray(sites) ? sites : [];
  const map = new Map(safeSites.map((x) => [x.id, x.name]));
  return safeIds.map((id) => map.get(id) || id).join(", ");
}

export type SelectOption = string | { value: string; label: string };

export function Select({
  name,
  options,
  label,
  value,
  required,
  disabled,
  onChange,
}: {
  name: string;
  options: readonly SelectOption[];
  label: string;
  value?: string | number;
  required?: boolean;
  disabled?: boolean;
  onChange?: (val: string) => void;
}) {
  const controlled = onChange !== undefined;
  return (
    <label>
      {label}
      <select
        name={name}
        required={required}
        disabled={disabled}
        {...(controlled
          ? {
              value: value ?? "",
              onChange: (e) => onChange(e.target.value),
            }
          : { defaultValue: value })}
      >
        {options.map((opt) => {
          const val = typeof opt === "string" ? opt : opt.value;
          const lbl = typeof opt === "string" ? opt : opt.label;
          return (
            <option key={val} value={val}>
              {lbl}
            </option>
          );
        })}
      </select>
    </label>
  );
}

export function SiteCheckboxList({
  sites,
  kind,
  selected,
  onChange,
}: {
  sites: Site[];
  kind: "point" | "shelter";
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const { t, statusName } = useI18n();
  const safeSites = Array.isArray(sites) ? sites : [];
  const safeSelected = Array.isArray(selected) ? selected : [];
  const options = safeSites.filter((x) => x.kind === kind);
  if (!options.length) {
    return (
      <small>
        {kind === "point"
          ? t("No collection centres available.", "कोई संग्रह केंद्र उपलब्ध नहीं है।")
          : t("No shelters available.", "कोई आश्रय स्थल उपलब्ध नहीं है।")}
      </small>
    );
  }
  const toggle = (id: string) => {
    onChange(
      safeSelected.includes(id)
        ? safeSelected.filter((x) => x !== id)
        : [...safeSelected, id],
    );
  };
  return (
    <div className="checkbox-grid">
      {options.map((x) => (
        <label key={x.id} className="checkbox-row">
          <input
            type="checkbox"
            checked={safeSelected.includes(x.id)}
            onChange={() => toggle(x.id)}
          />
          <span>
            {x.name} ({x.ward})
            {(x.status ?? "active") !== "active"
              ? ` - ${statusName(x.status ?? "")}`
              : ""}
          </span>
        </label>
      ))}
    </div>
  );
}

export function PasswordInput({
  name,
  label,
  autoComplete,
  required,
  minLength,
  disabled,
  value,
  onChange,
  placeholder,
}: {
  name: string;
  label: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  disabled?: boolean;
  value?: string;
  onChange?: (val: string) => void;
  placeholder?: string;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const controlled = onChange !== undefined;
  return (
    <label>
      {label}
      <div className="pw-wrap">
        <input
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          disabled={disabled}
          placeholder={placeholder}
          {...(controlled
            ? { value: value ?? "", onChange: (e) => onChange(e.target.value) }
            : {})}
        />
        <button
          type="button"
          className="pw-toggle"
          aria-label={visible ? t(`Hide ${label}`, `${label} छिपाएं`) : t(`Show ${label}`, `${label} दिखाएं`)}
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </label>
  );
}

export function passwordChecks(pw: string) {
  return {
    length: pw.length >= 10,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /[0-9]/.test(pw),
    symbol: /[^A-Za-z0-9\s]/.test(pw),
  };
}

export function isStrongPassword(pw: string) {
  const c = passwordChecks(pw);
  return c.length && c.upper && c.lower && c.number && c.symbol;
}

export function PasswordChecklist({
  checks,
}: {
  checks: ReturnType<typeof passwordChecks>;
}) {
  const { t } = useI18n();
  return (
    <div className="pw-rules" aria-live="polite">
      <span className={checks.length ? "ok" : ""}>{t("10+ chars", "10+ अक्षर")}</span>
      <span className={checks.upper ? "ok" : ""}>{t("Uppercase", "बड़ा अक्षर")}</span>
      <span className={checks.lower ? "ok" : ""}>{t("Lowercase", "छोटा अक्षर")}</span>
      <span className={checks.number ? "ok" : ""}>{t("Number", "अंक")}</span>
      <span className={checks.symbol ? "ok" : ""}>{t("Symbol", "चिह्न")}</span>
    </div>
  );
}
