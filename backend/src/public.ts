import type { State } from "../../packages/shared.ts";

export type PublicCollectionCentre = {
  id: string;
  name: string;
  ward: string;
  address?: string;
  contact?: string;
  status: "active";
  lat: number | null;
  lng: number | null;
  hasCoordinates: boolean;
};

/**
 * Returns strictly public, sanitized metadata for active collection centres only.
 * Never exposes internal stock quantities, lots, shelter data, notes, or audit history.
 * Archived and inactive centres are intentionally excluded.
 */
export function listPublicCollectionCentres(
  state: State,
): PublicCollectionCentre[] {
  return state.sites
    .filter((s) => s.kind === "point" && (s.status ?? "active") === "active")
    .map((s) => {
      const hasCoordinates =
        typeof s.lat === "number" &&
        typeof s.lng === "number" &&
        Number.isFinite(s.lat) &&
        Number.isFinite(s.lng) &&
        s.lat >= -90 &&
        s.lat <= 90 &&
        s.lng >= -180 &&
        s.lng <= 180;
      const address =
        typeof s.address === "string" && s.address.trim()
          ? s.address.trim()
          : undefined;
      const contact =
        typeof s.contact === "string" && s.contact.trim()
          ? s.contact.trim()
          : undefined;
      const name = typeof s.name === "string" ? s.name.trim() : "";
      const ward = typeof s.ward === "string" ? s.ward.trim() : "";
      return {
        id: s.id,
        name,
        ward,
        ...(address ? { address } : {}),
        ...(contact ? { contact } : {}),
        status: "active" as const,
        lat: hasCoordinates ? s.lat : null,
        lng: hasCoordinates ? s.lng : null,
        hasCoordinates,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
