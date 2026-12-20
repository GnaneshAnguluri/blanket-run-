import React, { useEffect, useState } from "react";
import { X } from "lucide-react";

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

export function DetailInspector({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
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
      className="inspector-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="inspector-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="between modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <small>{subtitle}</small>}
          </div>
          <button
            type="button"
            className="ghost sm"
            aria-label="Close inspector"
            onClick={onClose}
          >
            <X /> Close
          </button>
        </div>
        {children}
      </aside>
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
