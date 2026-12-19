import React, { useEffect, useState } from "react";
import { X, History, Image as ImageIcon } from "lucide-react";
import type { HistoryEntry, Site } from "../../packages/shared";
import { fetchPhotoUrl } from "../api";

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

export const roleLabel: Record<string, string> = {
  admin: "Admin",
  coordinator: "Coordinator",
  point_manager: "Point manager",
  shelter_staff: "Shelter staff",
  volunteer: "Volunteer",
};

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

export function Chip({ label, tone }: { label: string; tone?: string }) {
  const key = (tone ?? label).trim().split(/\s+/)[0].replace(/[^a-zA-Z0-9_-]/g, "");
  return <span className={"chip " + key}>{label}</span>;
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
      {action && <div className="row">{action}</div>}
    </div>
  );
}

export function Modal({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={wide ? "modal-wide" : undefined}
      >
        <div className="between modal-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="ghost sm"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X /> Close
          </button>
        </div>
        {children}
      </article>
    </div>
  );
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  danger,
  requireReason,
  reasonLabel = "Reason",
  reasonPlaceholder = "Enter reason for this action",
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  requireReason?: "optional" | "required";
  reasonLabel?: string;
  reasonPlaceholder?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const blocked = requireReason === "required" && !trimmed;

  return (
    <Modal title={title} onClose={onCancel}>
      <p className="modal-copy">{description}</p>
      {requireReason && (
        <label className="mt-12">
          {reasonLabel}
          {requireReason === "required" ? " (required)" : " (optional)"}
          <textarea
            rows={3}
            value={reason}
            placeholder={reasonPlaceholder}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            required={requireReason === "required"}
          />
        </label>
      )}
      <div className="row mt-16 modal-actions">
        <button type="button" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={danger ? "danger" : "primary"}
          disabled={busy || blocked}
          onClick={() => onConfirm(trimmed || undefined)}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

function formatDiffValue(v: unknown): string {
  if (v === undefined || v === null || v === "") return "-";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "none";
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}

export function HistoryList({ entries }: { entries?: HistoryEntry[] }) {
  if (!entries?.length) {
    return <EmptyState title="No recorded history yet" />;
  }
  const ordered = [...entries].sort((a, b) => b.time - a.time);
  return (
    <div className="history-list">
      {ordered.map((entry, idx) => {
        const keys = Array.from(
          new Set([
            ...Object.keys(entry.before || {}),
            ...Object.keys(entry.after || {}),
          ]),
        ).filter((k) => {
          const b = JSON.stringify(entry.before?.[k]);
          const a = JSON.stringify(entry.after?.[k]);
          return b !== a;
        });
        return (
          <div className="history-item" key={`${entry.time}-${entry.action}-${idx}`}>
            <div className="between">
              <b>{entry.action.replace(/_/g, " ")}</b>
              <small>{formatDateTime(entry.time)}</small>
            </div>
            <small>Actor: {entry.user}</small>
            {entry.reason && <p className="history-reason">Reason: {entry.reason}</p>}
            {keys.length > 0 && (
              <div className="history-diff">
                {keys.map((k) => (
                  <div key={k} className="diff-row">
                    <span>{k}</span>
                    <small>
                      {formatDiffValue(entry.before?.[k])} -&gt;{" "}
                      {formatDiffValue(entry.after?.[k])}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function HistoryDrawer({
  title,
  entries,
  onClose,
}: {
  title: string;
  entries?: HistoryEntry[];
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose} wide>
      <HistoryList entries={entries} />
    </Modal>
  );
}

export function HistoryButton({
  onClick,
  label = "History",
}: {
  onClick: () => void;
  label?: string;
}) {
  return (
    <button type="button" className="sm" onClick={onClick}>
      <History /> {label}
    </button>
  );
}

export function PhotoPreviewModal({
  photoKey,
  title = "Photo preview",
  onClose,
}: {
  photoKey: string;
  title?: string;
  onClose: () => void;
}) {
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activeReq = true;
    setLoading(true);
    setError("");
    fetchPhotoUrl(photoKey)
      .then((signedUrl) => {
        if (activeReq) setSrc(signedUrl);
      })
      .catch((e: Error) => {
        if (activeReq) setError(e.message || "Could not load photo");
      })
      .finally(() => {
        if (activeReq) setLoading(false);
      });
    return () => {
      activeReq = false;
    };
  }, [photoKey]);

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="photo-frame">
        {loading && <p>Loading photo...</p>}
        {error && <div className="warning">{error}</div>}
        {!loading && !error && src && (
          <img src={src} alt={title} className="preview-img" />
        )}
      </div>
    </Modal>
  );
}

export function PhotoButton({
  photoKey,
  title,
  label = "View photo",
}: {
  photoKey?: string;
  title?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!photoKey) return null;
  return (
    <>
      <button type="button" className="sm" onClick={() => setOpen(true)}>
        <ImageIcon /> {label}
      </button>
      {open && (
        <PhotoPreviewModal
          photoKey={photoKey}
          title={title}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
