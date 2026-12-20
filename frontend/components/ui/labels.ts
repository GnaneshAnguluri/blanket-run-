import type { WeatherFreshness, WeatherRefreshSummary } from "../../../packages/weather-types";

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

export function weatherStatusLabel(freshness: WeatherFreshness): string {
  return WEATHER_STATUS_LABELS[freshness] ?? "Unavailable";
}

export function weatherStatusDescription(
  freshness: WeatherFreshness,
  providerStatus?: string,
): string {
  const detail = providerStatus ? providerStatus.replace(/_/g, " ") : "";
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

export function formatRefreshSummary(result: WeatherRefreshSummary): string {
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
