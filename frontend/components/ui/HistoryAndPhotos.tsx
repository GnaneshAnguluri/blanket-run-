import React, { useEffect, useRef, useState } from "react";
import { History, Image as ImageIcon } from "lucide-react";
import type { HistoryEntry } from "../../../packages/shared";
import { fetchPhotoUrl } from "../../api";
import { useI18n } from "../../i18n/context";
import { EmptyState } from "./Primitives";
import { Modal } from "./Overlays";

function formatDiffValue(v: unknown, t: (en: string, hi: string) => string): string {
  if (v === undefined || v === null || v === "") return "-";
  if (Array.isArray(v)) return v.length ? v.join(", ") : t("none", "कोई नहीं");
  if (typeof v === "boolean") return v ? t("yes", "हाँ") : t("no", "नहीं");
  return String(v);
}

export function HistoryList({ entries }: { entries?: HistoryEntry[] }) {
  const { t, formatLocaleDate } = useI18n();
  if (!entries?.length) {
    return <EmptyState title={t("No recorded history yet", "अभी कोई इतिहास दर्ज नहीं है")} />;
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
        ).filter(
          (k) =>
            JSON.stringify(entry.before?.[k]) !==
            JSON.stringify(entry.after?.[k]),
        );
        return (
          <div
            className="history-item"
            key={`${entry.time}-${entry.action}-${idx}`}
          >
            <div className="between">
              <b>{String(entry.action || "update").replace(/_/g, " ")}</b>
              <small>
                {formatLocaleDate(entry.time, {
                  day: "2-digit",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </small>
            </div>
            <small>{t("Actor", "कर्ता")}: {entry.user}</small>
            {entry.reason && (
              <p className="history-reason">{t("Reason", "कारण")}: {entry.reason}</p>
            )}
            {keys.length > 0 && (
              <div className="history-diff">
                {keys.map((k) => (
                  <div key={k} className="diff-row">
                    <span>{k}</span>
                    <small>
                      {formatDiffValue(entry.before?.[k], t)} -&gt;{" "}
                      {formatDiffValue(entry.after?.[k], t)}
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
  label,
}: {
  onClick: () => void;
  label?: string;
}) {
  const { t } = useI18n();
  return (
    <button type="button" className="sm" onClick={onClick}>
      <History /> {label ?? t("History", "इतिहास")}
    </button>
  );
}

export function PhotoPreviewModal({
  photoKey,
  title,
  onClose,
}: {
  photoKey: string;
  title?: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const resolvedTitle = title ?? t("Photo preview", "फ़ोटो पूर्वावलोकन");
  const [src, setSrc] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let activeReq = true;
    setLoading(true);
    setError("");
    fetchPhotoUrl(photoKey)
      .then((signedUrl) => {
        if (activeReq) setSrc(signedUrl);
      })
      .catch((e: Error) => {
        if (activeReq) {
          setError(e.message || tRef.current("Could not load photo", "फ़ोटो लोड नहीं हो सकी"));
        }
      })
      .finally(() => {
        if (activeReq) setLoading(false);
      });
    return () => {
      activeReq = false;
    };
  }, [photoKey, retryCount]);

  return (
    <Modal title={resolvedTitle} onClose={onClose} wide>
      <div className="photo-frame">
        {loading && <p>{t("Loading photo...", "फ़ोटो लोड हो रही है...")}</p>}
        {error && (
          <div className="warning between">
            <span>{error}</span>
            <button type="button" className="sm" onClick={() => setRetryCount((n) => n + 1)}>
              {t("Retry", "पुनः प्रयास करें")}
            </button>
          </div>
        )}
        {!loading && !error && src && (
          <img src={src} alt={resolvedTitle} className="preview-img" />
        )}
      </div>
    </Modal>
  );
}

export function PhotoButton({
  photoKey,
  title,
  label,
}: {
  photoKey?: string;
  title?: string;
  label?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!photoKey) return null;
  return (
    <>
      <button type="button" className="sm" onClick={() => setOpen(true)}>
        <ImageIcon /> {label ?? t("View photo", "फ़ोटो देखें")}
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
