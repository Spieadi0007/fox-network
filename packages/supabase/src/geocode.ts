/**
 * Address → coordinates, through OpenStreetMap's Nominatim. Free and keyless,
 * but limited to one request a second, so callers geocode a few sites at a
 * time (see locateMissingSites) rather than in bulk.
 */
const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "FoxNetwork-platform/1.0 (+https://admin.foxnetwork.io)";

/** Addresses that found nothing, so a page visit doesn't ask again. */
const misses = new Set<string>();

export type GeoPlace = {
  address?: string | null;
  zip_code?: string | null;
  city?: string | null;
  state?: string | null;
};

export function addressLine(p: GeoPlace): string {
  return [p.address, p.zip_code, p.city, p.state]
    .map((s) => (s ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

export async function geocode(p: GeoPlace): Promise<{ lat: number; lng: number } | null> {
  const key = addressLine(p);
  if (key.length < 4 || misses.has(key)) return null;
  // A structured lookup (street + postcode + city) rather than free text:
  // free text matches junk like "test, Paris" to some road elsewhere in
  // France, while a structured one finds nothing, which is the right answer.
  const params = new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "fr,be,lu,ch,mc" });
  const street = p.address?.trim();
  const city = p.city?.trim();
  if (city) {
    if (street) params.set("street", street);
    params.set("city", city);
    if (p.zip_code?.trim()) params.set("postalcode", p.zip_code.trim());
  } else {
    params.set("q", key);
  }
  try {
    const res = await fetch(`${ENDPOINT}?${params}`, {
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "fr,en" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const hits = (await res.json()) as { lat: string; lon: string }[];
    if (!hits[0]) {
      misses.add(key);
      return null;
    }
    return { lat: Number(hits[0].lat), lng: Number(hits[0].lon) };
  } catch {
    return null;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
