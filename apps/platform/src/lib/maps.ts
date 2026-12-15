export type Place = {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  city?: string | null;
  zip_code?: string | null;
} | null;

/** A Google Maps directions link: coordinates when the site has them, else the address. */
export function directionsUrl(place: Place): string | null {
  if (!place) return null;
  if (place.latitude != null && place.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
  }
  const text = [place.address, place.zip_code, place.city].filter(Boolean).join(", ");
  return text ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}` : null;
}

/** Pin colours by job stage, shared by every map, its legend and its cards. */
export const STAGE_COLOR = {
  unassigned: "#ef4444",
  offered: "#f59e0b",
  accepted: "#3b82f6",
  en_route: "#8b5cf6",
  on_site: "#10b981",
  closed: "#a8a29e",
} as const;

/** A site with nothing open. */
export const SITE_COLOR = "#7c3aed";

/** Most pressing first: a site's pin takes the colour of its top job. */
export const STAGE_RANK = {
  unassigned: 0,
  offered: 1,
  en_route: 2,
  accepted: 3,
  on_site: 4,
  closed: 5,
} as const;
