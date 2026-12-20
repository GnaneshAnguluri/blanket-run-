import React, { useEffect, useState } from "react";
import { History, Image as ImageIcon } from "lucide-react";
import type { HistoryEntry } from "../../../packages/shared";
import { fetchPhotoUrl } from "../../api";
import { EmptyState } from "./Primitives";
import { formatDateTime } from "./FormFields";
import { Modal } from "./Overlays";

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
              <b>{entry.action.replace(/_/g, " ")}</b>
              <small>{formatDateTime(entry.time)}</small>
            </div>
            <small>Actor: {entry.user}</small>
            {entry.reason && (
              <p className="history-reason">Reason: {entry.reason}</p>
            )}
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
