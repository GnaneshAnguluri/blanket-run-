import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "../../i18n/context";

const dialogStack: symbol[] = [];
let savedBodyOverflow: string | null = null;

function getFocusable(container: HTMLElement): HTMLElement[] {
  const selector = [
    "a[href]",
    "button:not([disabled])",
    'input:not([disabled]):not([type="hidden"])',
    "select:not([disabled])",
    "textarea:not([disabled])",
    '[tabindex]:not([tabindex="-1"])',
  ].join(", ");
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.getClientRects().length > 0,
  );
}

function useDialogBehavior(
  panelRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
  dismissDisabled = false,
) {
  const onCloseRef = useRef(onClose);
  const dismissDisabledRef = useRef(dismissDisabled);
  onCloseRef.current = onClose;
  dismissDisabledRef.current = dismissDisabled;

  useEffect(() => {
    const token = Symbol("dialog");
    const prevActive =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (dialogStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    dialogStack.push(token);

    const panel = panelRef.current;
    if (panel) {
      const focusables = getFocusable(panel);
      if (focusables.length > 0) focusables[0].focus();
      else panel.focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== token) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (!dismissDisabledRef.current) onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const focusables = getFocusable(panelRef.current);
        if (!focusables.length) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !panelRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !panelRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const idx = dialogStack.indexOf(token);
      if (idx !== -1) dialogStack.splice(idx, 1);
      if (dialogStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        savedBodyOverflow = null;
      }
      if (prevActive?.isConnected) prevActive.focus();
    };
  }, [panelRef]);
}

export function Modal({
  title,
  onClose,
  wide,
  dismissDisabled,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  dismissDisabled?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLElement>(null);
  useDialogBehavior(panelRef, onClose, dismissDisabled);

  return (
    <div
      className="overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !dismissDisabled) onClose();
      }}
    >
      <article
        ref={panelRef}
        tabIndex={-1}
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
            disabled={dismissDisabled}
            aria-label={t("Close dialog", "संवाद बंद करें")}
            onClick={onClose}
          >
            <X /> {t("Close", "बंद करें")}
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
  dismissDisabled,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  dismissDisabled?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLElement>(null);
  useDialogBehavior(panelRef, onClose, dismissDisabled);

  return (
    <div
      className="inspector-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !dismissDisabled) onClose();
      }}
    >
      <aside
        ref={panelRef}
        tabIndex={-1}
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
            disabled={dismissDisabled}
            aria-label={t("Close inspector", "विवरण पैनल बंद करें")}
            onClick={onClose}
          >
            <X /> {t("Close", "बंद करें")}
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
  cancelLabel,
  danger,
  requireReason,
  reasonLabel,
  reasonPlaceholder,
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
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const blocked = requireReason === "required" && !trimmed;
  const resolvedCancel = cancelLabel ?? t("Cancel", "रद्द करें");
  const resolvedReasonLabel = reasonLabel ?? t("Reason", "कारण");
  const resolvedPlaceholder =
    reasonPlaceholder ?? t("Enter reason for this action", "इस कार्रवाई का कारण लिखें");

  return (
    <Modal title={title} onClose={onCancel} dismissDisabled={busy}>
      <p className="modal-copy">{description}</p>
      {requireReason && (
        <label className="mt-12">
          {resolvedReasonLabel}
          {requireReason === "required"
            ? t(" (required)", " (आवश्यक)")
            : t(" (optional)", " (वैकल्पिक)")}
          <textarea
            rows={3}
            value={reason}
            placeholder={resolvedPlaceholder}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            required={requireReason === "required"}
          />
        </label>
      )}
      <div className="row mt-16 modal-actions">
        <button type="button" onClick={onCancel} disabled={busy}>
          {resolvedCancel}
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
