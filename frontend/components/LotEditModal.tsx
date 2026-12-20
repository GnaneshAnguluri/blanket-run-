import React from "react";
import {
  type Lot,
  type State,
  conditions,
  sizes,
  stock,
} from "../../packages/shared";
import type { SubmitFn } from "./AdminViews";
import { Modal, Select, values } from "./Shared";

export function LotEditModal({
  s,
  lot,
  busy,
  submit,
  onClose,
}: {
  s: State;
  lot: Lot;
  busy: boolean;
  submit: SubmitFn;
  onClose: () => void;
}) {
  const st = stock(s, lot);
  return (
    <Modal title={`Correct lot - ${lot.id}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = values(e.currentTarget);
          const reason = String(f.reason || "").trim();
          if (!reason) return;
          await submit("lot_update", {
            lot: lot.id,
            qty: Number(f.qty),
            condition: f.condition,
            size: f.size,
            warmth: Number(f.warmth),
            source: String(f.source || "").trim(),
            notes: String(f.notes || "").trim(),
            reason,
          });
          onClose();
        }}
      >
        <div className="pair">
          <label>
            Quantity (min {st.used})
            <input
              name="qty"
              type="number"
              min={st.used}
              max={10000}
              defaultValue={lot.qty}
              required
            />
          </label>
          <Select
            name="condition"
            label="Condition"
            value={lot.condition}
            options={st.incoming > 0 ? ["New", "Good"] : conditions}
          />
          <Select name="size" label="Size" value={lot.size} options={sizes} />
          <Select
            name="warmth"
            label="Warmth"
            value={String(lot.warmth)}
            options={["1", "2", "3", "4", "5"]}
          />
        </div>
        <label>
          Source
          <input name="source" defaultValue={lot.source || ""} maxLength={120} />
        </label>
        <label>
          Notes
          <textarea
            name="notes"
            rows={2}
            defaultValue={lot.notes || ""}
            maxLength={500}
          />
        </label>
        <label>
          Correction reason (required)
          <textarea
            name="reason"
            rows={2}
            maxLength={300}
            placeholder="Explain why this lot is being corrected"
            required
          />
        </label>
        <button className="primary" disabled={busy}>
          Save correction
        </button>
      </form>
    </Modal>
  );
}
