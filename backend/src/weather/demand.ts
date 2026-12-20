import {
  clean,
  demand,
  isActiveSite,
  isOpenNeed,
  stock,
  type Site,
  type State,
} from "../../../packages/shared.ts";
import {
  DEFAULT_WEATHER_CONFIG,
  type BlanketDemandRecommendation,
  type ColdRiskAssessment,
  type WeatherConfig,
} from "../../../packages/weather-types.ts";

const SUSTAINED_EXPOSURE_EXTRA_PER_OCCUPANT = 0.15;

function parseOccupancy(site: Site): number | null {
  const raw = (site as Site & { occupancy?: unknown }).occupancy;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0
    ? Math.floor(raw)
    : null;
}

export function computeOrgUsableBlanketStock(state: State): number {
  const activePointIds = new Set(
    state.sites
      .filter((s) => s.kind === "point" && isActiveSite(s))
      .map((s) => s.id),
  );

  let total = 0;
  for (const lot of state.lots) {
    if (lot.item !== "Blanket" || !clean(lot) || !activePointIds.has(lot.site)) {
      continue;
    }
    total += Math.max(0, stock(state, lot).left);
  }
  return total;
}

export function calculateShelterBlanketDemand(
  site: Site,
  state: State,
  risk: ColdRiskAssessment,
  config: WeatherConfig = DEFAULT_WEATHER_CONFIG,
  now = Date.now(),
  precomputedOrgStock?: number,
): BlanketDemandRecommendation {
  const currentUsableStock = precomputedOrgStock ?? computeOrgUsableBlanketStock(state);

  let approvedDemand = 0;
  let reservedStock = 0;
  let incomingStock = 0;
  let deliveredStock = 0;
  let currentShortage = 0;

  for (const need of state.needs) {
    if (need.site !== site.id || need.item !== "Blanket" || !isOpenNeed(need)) {
      continue;
    }
    const summary = demand(state, need);
    approvedDemand += need.qty;
    reservedStock += summary.reserved;
    incomingStock += summary.incoming;
    deliveredStock += summary.delivered;
    currentShortage += summary.gap;
  }

  const occupancy = parseOccupancy(site);
  const reasons: string[] = [
    `Approved open Blanket requests: ${approvedDemand} (delivered: ${deliveredStock}, incoming: ${incomingStock}, reserved: ${reservedStock}, current shortage: ${currentShortage}).`,
    `Usable clean Blanket stock at active collection points: ${currentUsableStock}.`,
  ];

  let forecastAdditionalDemand = 0;

  if (risk.level === "Unknown") {
    reasons.push(
      "Weather risk is Unknown; no forecast-driven extra blankets suggested.",
    );
  } else if (occupancy === null) {
    reasons.push(
      "Occupancy count not configured; set shelter occupancy to estimate weather-driven extra blankets beyond approved requests.",
    );
    reasons.push(
      `Cold risk is ${risk.level} against an approved Blanket baseline of ${approvedDemand}; no occupancy count was assumed.`,
    );
  } else {
    const perBaseline = config.blanketDemand.perOccupantBaseline;
    const riskMultiplier = config.blanketDemand.extraPerRisk[risk.level];
    const bonusHours = config.blanketDemand.sustainedExposureBonusHours;

    const baseline = Math.ceil(occupancy * perBaseline);
    const riskExtra = Math.ceil(occupancy * riskMultiplier);
    const exposureBonus =
      risk.coldExposureHours >= bonusHours && risk.level !== "Normal"
        ? Math.ceil(occupancy * SUSTAINED_EXPOSURE_EXTRA_PER_OCCUPANT)
        : 0;

    const forecastTarget = baseline + riskExtra + exposureBonus;
    const coveredAndShortage = deliveredStock + incomingStock + currentShortage;
    forecastAdditionalDemand = Math.max(0, forecastTarget - coveredAndShortage);

    reasons.push(
      `Occupancy: ${occupancy}; baseline target is ${baseline} (${perBaseline} Blanket per occupant).`,
    );
    reasons.push(
      `Cold risk ${risk.level} adds +${riskExtra} (${riskMultiplier} extra per occupant).`,
    );
    if (exposureBonus > 0) {
      reasons.push(
        `Sustained exposure bonus adds +${exposureBonus} (${risk.coldExposureHours}h below threshold >= ${bonusHours}h; ${SUSTAINED_EXPOSURE_EXTRA_PER_OCCUPANT} per occupant).`,
      );
    } else if (risk.level !== "Normal") {
      reasons.push(
        `Sustained exposure bonus is +0 (${risk.coldExposureHours}h below threshold < ${bonusHours}h).`,
      );
    }
    reasons.push(
      `Forecast target is ${forecastTarget}; existing approved pipeline (delivered + incoming + current shortage) covers ${coveredAndShortage}.`,
    );
    reasons.push(
      `Forecast-driven additional Blanket demand: ${forecastAdditionalDemand}.`,
    );
  }

  return {
    siteId: site.id,
    shelterName: site.name,
    item: "Blanket",
    currentUsableStock,
    reservedStock,
    incomingStock,
    deliveredStock,
    approvedDemand,
    currentShortage,
    forecastAdditionalDemand,
    suggestedAdditional: forecastAdditionalDemand,
    occupancy,
    coldRisk: risk.level,
    reasons,
    calculatedAt: now,
  };
}
