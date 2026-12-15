/**
 * The dispatch engine: who should take a job.
 *
 * A technician is eligible when they are available (not Off, not already on
 * the road or on site for another job), hold every certification the job's
 * service type requires (valid today), are within their travel radius, have
 * not declined this job, and we know where they are. Eligible technicians
 * come first, nearest first; ties go to whoever has fewer open jobs.
 *
 * Distances are straight-line; ETA assumes roads are ~1.3x longer and an
 * average van speed of 35 km/h, which is about right for urban France.
 *
 * Not a server action: callers pass their own (RLS) client.
 */
import { geocode } from "./geocode";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];
/** A live position older than this is ignored in favour of the base. */
const LIVE_FOR_MS = 12 * 3_600_000;
const ROAD_FACTOR = 1.3;
const VAN_KMH = 35;

export type Candidate = {
  id: string;
  name: string;
  /** Straight-line km, null when either end has no coordinates. */
  km: number | null;
  etaMin: number | null;
  /** Where the distance is measured from. */
  from: "live" | "base" | null;
  openJobs: number;
  ok: boolean;
  /** Why not, when not eligible. */
  why: string[];
};

export type Ranking = {
  jobId: string;
  siteLocated: boolean;
  required: { id: string; name: string }[];
  candidates: Candidate[];
  best: Candidate | null;
};

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const etaMinutes = (km: number) => Math.max(1, Math.round(((km * ROAD_FACTOR) / VAN_KMH) * 60));

type Tech = {
  id: string;
  name: string | null;
  email: string;
  availability: string | null;
  max_radius_km: number | null;
  base_lat: number | null;
  base_lng: number | null;
  last_lat: number | null;
  last_lng: number | null;
  last_located_at: string | null;
};

type Job = {
  id: string;
  action_type: string;
  assigned_to: string | null;
  declined_by: string[] | null;
  location_id: string | null;
  project_id: string | null;
};

type Site = {
  id: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** Everything ranking needs that is the same for every job in the org. */
export type Roster = {
  techs: Tech[];
  /** technician id → certification ids valid today */
  certs: Map<string, Set<string>>;
  /** action type code → required certifications */
  required: Map<string, { id: string; name: string }[]>;
  /** technician id → job ids they are on the road or on site for */
  busy: Map<string, Set<string>>;
  openJobs: Map<string, number>;
};

export async function loadRoster(db: Db, orgId: string, now = new Date()): Promise<Roster> {
  const today = now.toISOString().slice(0, 10);
  const [{ data: techs }, { data: held }, { data: reqs }, { data: jobs }] = await Promise.all([
    db
      .from("profiles")
      .select("id, name, email, availability, max_radius_km, base_lat, base_lng, last_lat, last_lng, last_located_at")
      .eq("organization_id", orgId)
      .eq("role", "technician"),
    db.from("technician_certifications").select("technician_id, certification_id, expires_on").eq("organization_id", orgId),
    db
      .from("service_type_certifications")
      .select("action_type_code, certification:certifications(id, name)")
      .eq("organization_id", orgId),
    db
      .from("actions")
      .select("id, assigned_to, en_route_at, actual_start, status")
      .eq("organization_id", orgId)
      .not("assigned_to", "is", null)
      .in("status", OPEN),
  ]);

  const certs = new Map<string, Set<string>>();
  for (const h of (held ?? []) as { technician_id: string; certification_id: string; expires_on: string | null }[]) {
    if (h.expires_on && h.expires_on < today) continue;
    if (!certs.has(h.technician_id)) certs.set(h.technician_id, new Set());
    certs.get(h.technician_id)!.add(h.certification_id);
  }
  const required = new Map<string, { id: string; name: string }[]>();
  for (const r of (reqs ?? []) as { action_type_code: string; certification: { id: string; name: string } | null }[]) {
    if (!r.certification) continue;
    if (!required.has(r.action_type_code)) required.set(r.action_type_code, []);
    required.get(r.action_type_code)!.push(r.certification);
  }
  const busy = new Map<string, Set<string>>();
  const openJobs = new Map<string, number>();
  for (const j of (jobs ?? []) as { id: string; assigned_to: string; en_route_at: string | null; actual_start: string | null; status: string }[]) {
    openJobs.set(j.assigned_to, (openJobs.get(j.assigned_to) ?? 0) + 1);
    if (j.en_route_at || j.actual_start || j.status === "in_progress") {
      if (!busy.has(j.assigned_to)) busy.set(j.assigned_to, new Set());
      busy.get(j.assigned_to)!.add(j.id);
    }
  }
  return { techs: (techs ?? []) as Tech[], certs, required, busy, openJobs };
}

/** Where a technician is: their live position if recent, else their base. */
export function techPosition(t: Tech, now = new Date()) {
  if (t.last_lat != null && t.last_lng != null && t.last_located_at) {
    if (now.getTime() - new Date(t.last_located_at).getTime() < LIVE_FOR_MS) {
      return { lat: t.last_lat, lng: t.last_lng, from: "live" as const };
    }
  }
  if (t.base_lat != null && t.base_lng != null) return { lat: t.base_lat, lng: t.base_lng, from: "base" as const };
  return null;
}

/**
 * The job's site, with coordinates. A site that has never been placed is
 * geocoded now (and saved) when `geocodeMissing` allows it, since Nominatim
 * takes one request a second.
 */
export async function jobSite(db: Db, job: Job, geocodeMissing: boolean): Promise<Site | null> {
  let locId = job.location_id;
  if (!locId && job.project_id) {
    const { data: p } = await db.from("projects").select("location_id").eq("id", job.project_id).maybeSingle();
    locId = p?.location_id ?? null;
  }
  if (!locId) return null;
  const { data: site } = await db
    .from("locations")
    .select("id, address, city, zip_code, state, latitude, longitude")
    .eq("id", locId)
    .maybeSingle();
  if (!site) return null;
  if ((site.latitude == null || site.longitude == null) && geocodeMissing) {
    const hit = await geocode(site);
    if (hit) {
      await db.from("locations").update({ latitude: hit.lat, longitude: hit.lng }).eq("id", site.id);
      site.latitude = hit.lat;
      site.longitude = hit.lng;
    }
  }
  return site as Site;
}

export function rank(job: Job, site: Site | null, roster: Roster, now = new Date()): Ranking {
  const required = roster.required.get(job.action_type) ?? [];
  const at = site && site.latitude != null && site.longitude != null ? { lat: site.latitude, lng: site.longitude } : null;
  const declined = new Set(job.declined_by ?? []);

  const candidates: Candidate[] = roster.techs.map((t) => {
    const pos = techPosition(t, now);
    const km = pos && at ? haversineKm(pos, at) : null;
    const why: string[] = [];
    const busyWith = [...(roster.busy.get(t.id) ?? [])].filter((id) => id !== job.id);
    if (t.availability === "off") why.push("Off");
    else if (busyWith.length) why.push("On another job");
    const held = roster.certs.get(t.id) ?? new Set<string>();
    const missing = required.filter((c) => !held.has(c.id));
    if (missing.length) why.push(`Missing ${missing.map((c) => c.name).join(", ")}`);
    if (declined.has(t.id)) why.push("Declined this job");
    if (!pos) why.push("No location");
    else if (km != null && t.max_radius_km && km > t.max_radius_km) why.push(`Outside ${t.max_radius_km} km radius`);
    return {
      id: t.id,
      name: t.name || t.email,
      km: km == null ? null : Math.round(km * 10) / 10,
      etaMin: km == null ? null : etaMinutes(km),
      from: pos?.from ?? null,
      openJobs: roster.openJobs.get(t.id) ?? 0,
      ok: why.length === 0,
      why,
    };
  });

  candidates.sort(
    (a, b) =>
      Number(b.ok) - Number(a.ok) ||
      (a.km ?? Infinity) - (b.km ?? Infinity) ||
      a.openJobs - b.openJobs ||
      a.name.localeCompare(b.name),
  );
  return { jobId: job.id, siteLocated: !!at, required, candidates, best: candidates.find((c) => c.ok) ?? null };
}

export const JOB_FIELDS = "id, action_type, assigned_to, declined_by, location_id, project_id";

/** Load, locate and rank one job. */
export async function rankJob(db: Db, orgId: string, jobId: string, roster?: Roster): Promise<Ranking | null> {
  const { data: job } = await db.from("actions").select(JOB_FIELDS).eq("id", jobId).eq("organization_id", orgId).maybeSingle();
  if (!job) return null;
  const site = await jobSite(db, job as Job, true);
  return rank(job as Job, site, roster ?? (await loadRoster(db, orgId)));
}

/**
 * Give a job to a technician, recording how far they are from it (priced as
 * travel, 050). Before 050 the column doesn't exist, so retry without it.
 */
export async function assignJob(db: Db, jobId: string, to: { id: string; km: number | null } | null) {
  const row = { assigned_to: to?.id ?? null, distance_km: to?.km ?? null };
  let res = await db.from("actions").update(row).eq("id", jobId).select("id");
  if (res.error && /distance_km/.test(res.error.message ?? "")) {
    res = await db.from("actions").update({ assigned_to: row.assigned_to }).eq("id", jobId).select("id");
  }
  return res as { data: { id: string }[] | null; error: { message: string } | null };
}

/**
 * Offer a job to its best match. Returns who it went to, or why nobody.
 * Assigning makes it "offered" (047 resets the flow on reassignment).
 */
export async function offerToBest(
  db: Db,
  orgId: string,
  jobId: string,
  roster?: Roster,
): Promise<{ to: Candidate | null; reason?: string }> {
  const r = await rankJob(db, orgId, jobId, roster);
  if (!r) return { to: null, reason: "Job not found" };
  if (!r.best) {
    const reasons = new Set(r.candidates.flatMap((c) => c.why));
    return { to: null, reason: r.candidates.length ? [...reasons].slice(0, 3).join(" · ") : "No technicians yet" };
  }
  const { error } = await assignJob(db, jobId, r.best);
  if (error) return { to: null, reason: error.message };
  return { to: r.best };
}

/** Offer a new job automatically when the organisation has switched that on. */
export async function autoDispatch(db: Db, orgId: string, jobId: string) {
  const { data: org } = await db.from("organizations").select("auto_dispatch").eq("id", orgId).maybeSingle();
  if (!org?.auto_dispatch) return null;
  return offerToBest(db, orgId, jobId);
}
