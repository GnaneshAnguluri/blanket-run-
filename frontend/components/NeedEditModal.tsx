import React, { useState } from "react";
import {
  type Need,
  type State,
  demand,
  effectiveNeedPriority,
  priorityModes,
  site,
} from "../../packages/shared";
import type { SubmitFn } from "./AdminViews";
import { Modal, Select, values } from "./Shared";

export function NeedEditModal({
  s,
  need,
  busy,
  submit,
  onClose,
}: {
  s: State;
  need: Need;
  busy: boolean;
  submit: SubmitFn;
  onClose: () => void;
}) {
  const [editPreview, setEditPreview] = useState(demand(s, need).extra);
  const resolved = effectiveNeedPriority(s, need);

  return (
    <Modal
      title={`${site(s, need.site)?.name || need.site} - ${need.item}`}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = values(e.currentTarget);
          await submit("edit", {
            need: need.id,
            qty: Number(f.qty),
            priority: f.priority,
            open: f.open === "on",
            notes: String(f.notes || "").trim(),
            reason: String(f.reason || "").trim() || undefined,
          });
          onClose();
        }}
        onChange={(e) => {
          const f = values(e.currentTarget);
          const a = demand(s, need);
          setEditPreview(
            Math.max(
              0,
              a.incoming -
                (f.open === "on" ? Math.max(0, Number(f.qty) - a.delivered) : 0),
            ),
          );
        }}
      >
        <label>
          Required total
          <input
            type="number"
            min={0}
            max={10000}
            name="qty"
            defaultValue={need.qty}
            required
          />
        </label>
        <div>
          <Select
            name="priority"
            label="Priority"
            value={need.priority}
            options={priorityModes}
          />
          <small className="mt-4">
            Auto picks Normal, High (≤6°C), or Critical (≤4°C) from shelter weather
            {need.priority === "Auto" ? ` (currently ${resolved}).` : "."}
          </small>
        </div>
        <label className="checkbox-row">
          <input type="checkbox" name="open" defaultChecked={need.open} />
          <span>Intake open</span>
        </label>
        <label>
          Notes
          <textarea
            name="notes"
            rows={2}
            defaultValue={need.notes || ""}
            maxLength={500}
          />
        </label>
        <label>
          Reason (optional)
          <input name="reason" maxLength={300} />
        </label>
        <small>{editPreview} incoming items will need redirection</small>
        <button className="primary" disabled={busy}>
          Save need
        </button>
      </form>
    </Modal>
  );
}
