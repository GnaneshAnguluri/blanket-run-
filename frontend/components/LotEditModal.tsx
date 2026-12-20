import React, { useState } from "react";
import {
  type Lot,
  type State,
  conditions,
  sizes,
  stock,
} from "../../packages/shared";
import { useI18n } from "../i18n/context";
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
  const { t, sizeName, statusName } = useI18n();
  const [reasonError, setReasonError] = useState("");
  const st = stock(s, lot);
  const baseConditions: string[] = st.incoming > 0 ? ["New", "Good"] : [...conditions];
  if (!baseConditions.includes(lot.condition)) baseConditions.unshift(lot.condition);
  const conditionOpts = baseConditions.map((c) => ({ value: c, label: statusName(c) }));
  const sizeOpts = sizes.map((z) => ({ value: z, label: sizeName(z) }));

  return (
    <Modal title={`${t("Correct lot", "लॉट सुधारें")} - ${lot.id}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = values(e.currentTarget);
          const reason = String(f.reason || "").trim();
          if (!reason) {
            setReasonError(
              t("Please enter a correction reason.", "कृपया सुधार का कारण दर्ज करें।"),
            );
            return;
          }
          setReasonError("");
          const ok = await submit("lot_update", {
            lot: lot.id,
            qty: Number(f.qty),
            condition: f.condition,
            size: f.size,
            warmth: Number(f.warmth),
            source: String(f.source || "").trim(),
            notes: String(f.notes || "").trim(),
            reason,
          });
          if (ok) onClose();
        }}
      >
        <div className="pair">
          <label>
            {t(`Quantity (min ${st.used})`, `मात्रा (न्यूनतम ${st.used})`)}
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
            label={t("Condition", "स्थिति")}
            value={lot.condition}
            options={conditionOpts}
          />
          <Select name="size" label={t("Size", "आकार")} value={lot.size} options={sizeOpts} />
          <Select
            name="warmth"
            label={t("Warmth", "गर्माहट")}
            value={String(lot.warmth)}
            options={["1", "2", "3", "4", "5"]}
          />
        </div>
        <label>
          {t("Source", "स्रोत")}
          <input name="source" defaultValue={lot.source || ""} maxLength={120} />
        </label>
        <label>
          {t("Notes", "टिप्पणी")}
          <textarea
            name="notes"
            rows={2}
            defaultValue={lot.notes || ""}
            maxLength={500}
          />
        </label>
        <label>
          {t("Correction reason (required)", "सुधार का कारण (आवश्यक)")}
          <textarea
            name="reason"
            rows={2}
            maxLength={300}
            onChange={() => { if (reasonError) setReasonError(""); }}
            placeholder={t("Explain why this lot is being corrected", "बताएँ कि इस लॉट में सुधार क्यों किया जा रहा है")}
            required
          />
          {reasonError && <small className="text-danger" role="alert">{reasonError}</small>}
        </label>
        <button className="primary" disabled={busy}>
          {t("Save correction", "सुधार सहेजें")}
        </button>
      </form>
    </Modal>
  );
}
