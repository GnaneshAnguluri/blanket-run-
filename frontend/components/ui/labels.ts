import type { WeatherFreshness, WeatherRefreshSummary } from "../../../packages/weather-types";
import type { Lang } from "../../i18n/glossary";

/**
 * Centralized user-facing terminology helpers.
 * Keeps internal domain enums intact while presenting consistent,
 * enterprise-grade labels across all views.
 */
export const WEATHER_STATUS_LABELS: Record<WeatherFreshness, string> = {
  fresh: "Updated",
  stale: "Outdated",
  unavailable: "Unavailable",
  invalid: "Invalid data",
};

const WEATHER_STATUS_LABELS_HI: Record<WeatherFreshness, string> = {
  fresh: "अद्यतन",
  stale: "पुराना",
  unavailable: "अनुपलब्ध",
  invalid: "अमान्य डेटा",
};

export function weatherStatusLabel(freshness: WeatherFreshness, lang: Lang = "en"): string {
  const table = lang === "hi" ? WEATHER_STATUS_LABELS_HI : WEATHER_STATUS_LABELS;
  return table[freshness] ?? (lang === "hi" ? "अनुपलब्ध" : "Unavailable");
}

export function weatherStatusDescription(
  freshness: WeatherFreshness,
  providerStatus?: string,
  lang: Lang = "en",
): string {
  const detail = providerStatus ? providerStatus.replace(/_/g, " ") : "";
  if (lang === "hi") {
    if (freshness === "invalid") {
      return detail
        ? `मौसम पूर्वानुमान डेटा सत्यापित नहीं किया जा सका (${detail})।`
        : "मौसम पूर्वानुमान डेटा सत्यापित नहीं किया जा सका।";
    }
    if (freshness === "stale") {
      return "मौसम पूर्वानुमान पुराना हो चुका है और सफल अद्यतन की प्रतीक्षा में है।";
    }
    if (freshness === "unavailable") {
      return providerStatus === "missing_coords"
        ? "आश्रय स्थल के निर्देशांक अनुपलब्ध हैं। स्थल प्रबंधन में स्थान अद्यतन करें।"
        : "मौसम जानकारी फिलहाल अनुपलब्ध है।";
    }
    return "मौसम पूर्वानुमान अद्यतन है।";
  }
  if (freshness === "invalid") {
    return detail
      ? `Forecast data could not be validated (${detail}).`
      : "Forecast data could not be validated.";
  }
  if (freshness === "stale") {
    return "Forecast is outdated and awaiting a successful update.";
  }
  if (freshness === "unavailable") {
    return providerStatus === "missing_coords"
      ? "Missing shelter coordinates. Update the location in Site management."
      : "Weather information is currently unavailable.";
  }
  return "Forecast updated.";
}

export function formatRefreshSummary(result: WeatherRefreshSummary, lang: Lang = "en"): string {
  if (lang === "hi") {
    const parts = [
      `${result.fetched} आश्रय स्थल अद्यतन`,
      `${result.cacheHits} परिणाम कैश से पुनः प्रयुक्त`,
      `${result.dedupSaved} दोहराए गए अनुरोध टाले गए`,
    ];
    if (result.skipped > 0) parts.push(`${result.skipped} छोड़े गए`);
    if (result.failed > 0) parts.push(`${result.failed} विफल`);
    if (result.missingCoords > 0) {
      parts.push(`${result.missingCoords} अनुपलब्ध निर्देशांक`);
    }
    return `मौसम पूर्वानुमान अद्यतन पूरा हुआ। ${parts.join(", ")}।`;
  }
  const parts = [
    `${result.fetched} ${result.fetched === 1 ? "shelter" : "shelters"} updated`,
    `${result.cacheHits} ${result.cacheHits === 1 ? "result" : "results"} reused from cache`,
    `${result.dedupSaved} duplicate ${result.dedupSaved === 1 ? "request" : "requests"} avoided`,
  ];
  if (result.skipped > 0) parts.push(`${result.skipped} skipped`);
  if (result.failed > 0) parts.push(`${result.failed} failed`);
  if (result.missingCoords > 0) {
    parts.push(
      `${result.missingCoords} missing ${result.missingCoords === 1 ? "coordinate" : "coordinates"}`,
    );
  }
  return `Forecast update completed. ${parts.join(", ")}.`;
}

export const NO_FORECAST_MESSAGE =
  "Weather information is not available yet. An administrator can initiate a forecast update.";

export function noForecastMessage(lang: Lang = "en"): string {
  return lang === "hi"
    ? "मौसम जानकारी अभी उपलब्ध नहीं है। प्रशासक पूर्वानुमान अद्यतन शुरू कर सकते हैं।"
    : NO_FORECAST_MESSAGE;
}
