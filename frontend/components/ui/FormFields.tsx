import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { Role, Site } from "../../../packages/shared";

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

export function siteNames(sites: Site[], ids: string[]): string {
  if (!ids.length) return "All / None";
  const map = new Map(sites.map((x) => [x.id, x.name]));
  return ids.map((id) => map.get(id) || id).join(", ");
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
  const options = sites.filter((x) => x.kind === kind);
  if (!options.length) {
    return (
      <small>
        No {kind === "point" ? "collection points" : "shelters"} available.
      </small>
    );
  }
  const toggle = (id: string) => {
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id],
    );
  };
  return (
    <div className="checkbox-grid">
      {options.map((x) => (
        <label key={x.id} className="checkbox-row">
          <input
            type="checkbox"
            checked={selected.includes(x.id)}
            onChange={() => toggle(x.id)}
          />
          <span>
            {x.name} ({x.ward})
            {(x.status ?? "active") !== "active" ? ` - ${x.status}` : ""}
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
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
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
  return (
    <div className="pw-rules" aria-live="polite">
      <span className={checks.length ? "ok" : ""}>10+ chars</span>
      <span className={checks.upper ? "ok" : ""}>Uppercase</span>
      <span className={checks.lower ? "ok" : ""}>Lowercase</span>
      <span className={checks.number ? "ok" : ""}>Number</span>
      <span className={checks.symbol ? "ok" : ""}>Symbol</span>
    </div>
  );
}
