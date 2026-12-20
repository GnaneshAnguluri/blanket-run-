import React, { useState } from "react";
import {
  type Need,
  type State,
  demand,
  effectiveNeedPriority,
  priorityModes,
  site,
} from "../../packages/shared";
import {
  DEFAULT_WEATHER_CONFIG,
  type ShelterWeatherRecord,
  type WeatherConfig,
} from "../../packages/weather-types";
import { useI18n } from "../i18n/context";
import type { SubmitFn } from "./AdminViews";
import { Modal, Select, values } from "./Shared";
import { useWeatherContext } from "./weather/weatherContext";

export function NeedEditModal({
  s,
  need,
  busy,
  submit,
  onClose,
  weatherMap: weatherMapProp,
  weatherConfig: weatherConfigProp,
}: {
  s: State;
  need: Need;
  busy: boolean;
  submit: SubmitFn;
  onClose: () => void;
  weatherMap?: Record<string, ShelterWeatherRecord>;
  weatherConfig?: WeatherConfig;
}) {
  const { t, hi, itemName, statusName } = useI18n();
  const wx = useWeatherContext();
  const weatherMap = weatherMapProp ?? wx.weatherMap;
  const weatherConfig = weatherConfigProp ?? wx.weatherConfig;
  const { highMinC, criticalMinC } = (weatherConfig ?? DEFAULT_WEATHER_CONFIG).coldThresholds;
  const [editPreview, setEditPreview] = useState(demand(s, need).extra);
  const resolved = effectiveNeedPriority(s, need, weatherMap, weatherConfig);
  const priorityOptions = priorityModes.map((p) => ({
    value: p,
    label: statusName(p),
  }));

  return (
    <Modal
      title={`${site(s, need.site)?.name || need.site} - ${itemName(need.item)}`}
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = values(e.currentTarget);
          const ok = await submit("edit", {
            need: need.id,
            qty: Number(f.qty),
            priority: f.priority,
            open: f.open === "on",
            notes: String(f.notes || "").trim(),
            reason: String(f.reason || "").trim() || undefined,
          });
          if (ok) onClose();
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
          {t("Required total", "कुल आवश्यकता")}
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
            label={t("Priority", "प्राथमिकता")}
            value={need.priority}
            options={priorityOptions}
          />
          <small className="mt-4">
            {hi
              ? `स्वतः आश्रय स्थल के मौसम से सामान्य, उच्च (≤${highMinC}°C), या गंभीर (≤${criticalMinC}°C) चुनता है${need.priority === "Auto" ? ` (वर्तमान में ${statusName(resolved)})।` : "।"}`
              : `Auto picks Normal, High (≤${highMinC}°C), or Critical (≤${criticalMinC}°C) from shelter weather${need.priority === "Auto" ? ` (currently ${resolved}).` : "."}`}
          </small>
        </div>
        <label className="checkbox-row">
          <input type="checkbox" name="open" defaultChecked={need.open} />
          <span>{t("Intake open", "आपूर्ति स्वीकार जारी")}</span>
        </label>
        <label>
          {t("Notes", "टिप्पणी")}
          <textarea
            name="notes"
            rows={2}
            defaultValue={need.notes || ""}
            maxLength={500}
          />
        </label>
        <label>
          {t("Reason (optional)", "कारण (वैकल्पिक)")}
          <input name="reason" maxLength={300} />
        </label>
        <small>
          {hi
            ? `${editPreview} आने वाली वस्तुओं को पुनर्निर्देशित करना होगा`
            : `${editPreview} incoming items will need redirection`}
        </small>
        <button className="primary" disabled={busy}>
          {t("Save need", "अनुरोध सहेजें")}
        </button>
      </form>
    </Modal>
  );
}
