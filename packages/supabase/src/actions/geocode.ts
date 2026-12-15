"use server";

import { createServerClient } from "../client/server";
import { geocode, sleep } from "../geocode";

/** Sites geocoded per call: Nominatim allows one lookup a second. */
const PER_CALL = 8;

/**
 * Fill in coordinates for sites that have none, so they can go on a map.
 * Runs as the signed-in user: row-level security decides which of the given
 * sites they may update, and the rest are skipped. Returns what was placed.
 */
export async function locateMissingSites(
  locationIds: string[],
): Promise<{ id: string; lat: number; lng: number }[]> {
  const ids = [...new Set(locationIds)].slice(0, PER_CALL);
  if (ids.length === 0) return [];

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: rows } = await db
    .from("locations")
    .select("id, address, zip_code, city, state, latitude, longitude")
    .in("id", ids);

  const placed: { id: string; lat: number; lng: number }[] = [];
  let first = true;
  for (const row of (rows ?? []) as {
    id: string;
    address: string | null;
    zip_code: string | null;
    city: string | null;
    state: string | null;
    latitude: number | null;
    longitude: number | null;
  }[]) {
    if (row.latitude != null && row.longitude != null) {
      placed.push({ id: row.id, lat: row.latitude, lng: row.longitude });
      continue;
    }
    if (!first) await sleep(1100);
    first = false;
    const hit = await geocode(row);
    if (!hit) continue;
    // Saved only where RLS allows it; placed on this map either way.
    await db.from("locations").update({ latitude: hit.lat, longitude: hit.lng }).eq("id", row.id);
    placed.push({ id: row.id, ...hit });
  }
  return placed;
}
