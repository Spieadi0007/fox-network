import { NextResponse, type NextRequest } from "next/server";

/**
 * City and address suggestions for the technician sign-up form.
 *
 * Backed by Photon (photon.komoot.io), a free search over OpenStreetMap that
 * needs no key. It goes through here rather than straight from the browser
 * so we can keep results to Europe, drop the duplicates OSM has for the same
 * town (the city node and its administrative boundary), cache popular
 * lookups, and swap the provider later without touching the form.
 *
 *   GET /api/places?kind=city&q=lyo&lang=fr
 *   GET /api/places?kind=address&q=12 rue de la&lat=45.76&lon=4.83&lang=fr
 */

const PHOTON = "https://photon.komoot.io/api/";

// Roughly the continent: the box Photon searches inside. Country codes below
// do the exact cut (the box also takes in North Africa and the Middle East).
const EUROPE_BBOX = "-25,34,45,72";

const EUROPE = new Set([
  "AL", "AD", "AT", "BA", "BE", "BG", "BY", "CH", "CY", "CZ", "DE", "DK",
  "EE", "ES", "FI", "FO", "FR", "GB", "GI", "GR", "HR", "HU", "IE", "IS",
  "IT", "LI", "LT", "LU", "LV", "MC", "MD", "ME", "MK", "MT", "NL", "NO",
  "PL", "PT", "RO", "RS", "SE", "SI", "SK", "SM", "UA", "VA", "XK",
]);

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    housenumber?: string;
    street?: string;
    postcode?: string;
    city?: string;
    district?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    type?: string;
  };
};

export type Place = {
  /** What the input shows once picked. */
  label: string;
  /** The second, quieter line in the list. */
  detail: string;
  city: string;
  address: string | null;
  postcode: string | null;
  countryCode: string;
  lat: number;
  lon: number;
};

function toPlace(f: PhotonFeature, kind: "city" | "address"): Place | null {
  const p = f.properties;
  const cc = p.countrycode?.toUpperCase();
  if (!cc || !EUROPE.has(cc)) return null;
  const [lon, lat] = f.geometry.coordinates;

  if (kind === "city") {
    if (!p.name) return null;
    return {
      label: p.name,
      detail: [p.state ?? p.county, p.country].filter(Boolean).join(", "),
      city: p.name,
      address: null,
      postcode: p.postcode ?? null,
      countryCode: cc,
      lat,
      lon,
    };
  }

  // A house has a number on a street; a street result has its name in `name`.
  const street = p.street ?? (p.type === "street" ? p.name : undefined);
  if (!street) return null;
  const line = p.housenumber ? `${p.housenumber} ${street}` : street;
  const city = p.city ?? p.district ?? p.county ?? "";
  return {
    label: line,
    detail: [p.postcode, city, p.country].filter(Boolean).join(" "),
    city,
    address: line,
    postcode: p.postcode ?? null,
    countryCode: cc,
    lat,
    lon,
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = (params.get("q") ?? "").trim().slice(0, 120);
  const kind = params.get("kind") === "address" ? "address" : "city";
  const lang = params.get("lang") === "en" ? "en" : "fr";

  if (q.length < 2) return NextResponse.json({ places: [] });

  const url = new URL(PHOTON);
  url.searchParams.set("q", q);
  url.searchParams.set("lang", lang);
  url.searchParams.set("limit", "12");
  url.searchParams.set("bbox", EUROPE_BBOX);
  if (kind === "city") {
    url.searchParams.append("layer", "city");
  } else {
    url.searchParams.append("layer", "house");
    url.searchParams.append("layer", "street");
    // Lean towards the city they already picked.
    const lat = Number(params.get("lat"));
    const lon = Number(params.get("lon"));
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) {
      url.searchParams.set("lat", String(lat));
      url.searchParams.set("lon", String(lon));
    }
  }

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "FoxNetwork website (technician sign-up)" },
      // The same few towns get typed over and over; a day is plenty fresh.
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    const data = (await res.json()) as { features: PhotonFeature[] };

    const seen = new Set<string>();
    const places: Place[] = [];
    for (const f of data.features ?? []) {
      const place = toPlace(f, kind);
      if (!place) continue;
      const key = `${place.label}|${place.detail}`.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(place);
      if (places.length === 6) break;
    }
    return NextResponse.json({ places });
  } catch (err) {
    console.error("places lookup failed", err);
    // The form lets people type the place by hand when this is empty.
    return NextResponse.json({ places: [], unavailable: true });
  }
}
