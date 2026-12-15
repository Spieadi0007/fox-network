"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";
import { geocode } from "../geocode";
import { JOB_FIELDS, assignJob, jobSite, loadRoster, offerToBest, rank, rankJob } from "../dispatch";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];
const BOARD = "/dashboard/dispatch";

async function context() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: me } = await db.from("profiles").select("organization_id, role").eq("id", user.id).single();
  if (!me?.organization_id) return null;
  return { db, orgId: me.organization_id as string, userId: user.id, role: me.role as string };
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function back(f: FormData, fallback: string) {
  const b = text(f, "back");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}
function done(path: string, msg: { success?: string; error?: string }): never {
  revalidatePath(BOARD);
  revalidatePath("/dashboard/map");
  revalidatePath("/dashboard/actions");
  const [p] = path.split("?");
  revalidatePath(p);
  const q = msg.error ? `error=${encodeURIComponent(msg.error)}` : `success=${encodeURIComponent(msg.success ?? "Done")}`;
  redirect(`${p}?${q}`);
}
const isStaff = (role: string) => role === "admin" || role === "manager";

/** "Dispatch now": offer one job to its best match. */
export async function dispatchNow(f: FormData) {
  const id = text(f, "action_id");
  const to = back(f, `/dashboard/actions/${id}`);
  const c = await context();
  if (!c || !isStaff(c.role)) done(to, { error: "Only managers and admins can dispatch." });
  const res = await offerToBest(c.db, c.orgId, id);
  if (!res.to) done(to, { error: `Nobody eligible: ${res.reason}` });
  const where = res.to.km != null ? ` (${res.to.km} km, ~${res.to.etaMin} min)` : "";
  done(to, { success: `Offered to ${res.to.name}${where}` });
}

/** Pick a technician by hand, eligible or not. */
export async function assignTechnician(f: FormData) {
  const id = text(f, "action_id");
  const tech = text(f, "technician_id");
  const to = back(f, `/dashboard/actions/${id}`);
  const c = await context();
  if (!c || !isStaff(c.role)) done(to, { error: "Only managers and admins can dispatch." });
  const ranking = tech ? await rankJob(c.db, c.orgId, id) : null;
  const pick = ranking?.candidates.find((x) => x.id === tech) ?? (tech ? { id: tech, km: null } : null);
  const { data, error } = await assignJob(c.db, id, pick);
  if (error || !data?.length) done(to, { error: "Couldn't assign this job." });
  done(to, { success: tech ? "Job offered" : "Job unassigned" });
}

/**
 * Offer every waiting job, most urgent SLA first. A technician offered one
 * job in this run is treated as taken for the rest of it.
 */
export async function dispatchAll(f: FormData) {
  const to = back(f, BOARD);
  const c = await context();
  if (!c || !isStaff(c.role)) done(to, { error: "Only managers and admins can dispatch." });
  const { data: jobs } = await c.db
    .from("actions")
    .select(`${JOB_FIELDS}, requested_at, priority`)
    .eq("organization_id", c.orgId)
    .is("assigned_to", null)
    .in("status", OPEN);
  const HOURS: Record<string, number> = { low: 120, medium: 72, high: 24, critical: 4 };
  const due = (j: { requested_at: string; priority: string }) =>
    new Date(j.requested_at).getTime() + (HOURS[j.priority] ?? 72) * 3_600_000;
  const list = ((jobs ?? []) as { id: string; requested_at: string; priority: string }[]).sort((a, b) => due(a) - due(b));
  if (!list.length) done(to, { success: "Nothing is waiting" });

  const roster = await loadRoster(c.db, c.orgId);
  let offered = 0;
  let geocodes = 0;
  for (const j of list) {
    const site = await jobSite(c.db, j as never, geocodes < 5);
    geocodes += 1;
    const r = rank(j as never, site, roster);
    if (!r.best) continue;
    const { error } = await assignJob(c.db, j.id, r.best);
    if (error) continue;
    offered += 1;
    // Taken for the rest of this run.
    roster.busy.set(r.best.id, new Set([...(roster.busy.get(r.best.id) ?? []), j.id]));
  }
  const left = list.length - offered;
  done(to, {
    success: `Offered ${offered} job${offered === 1 ? "" : "s"}${left ? `, ${left} still waiting for an eligible technician` : ""}`,
  });
}

export async function setAutoDispatch(f: FormData) {
  const to = back(f, BOARD);
  const c = await context();
  if (!c || c.role !== "admin") done(to, { error: "Only admins can change this." });
  const on = text(f, "on") === "1";
  const { data, error } = await c.db.from("organizations").update({ auto_dispatch: on }).eq("id", c.orgId).select("id");
  if (error || !data?.length) done(to, { error: "Couldn't change auto-dispatch." });
  done(to, { success: on ? "New jobs will be offered automatically" : "Auto-dispatch off" });
}

/** The required-certifications grid: one checkbox per service type × certification. */
export async function saveRequiredCertifications(f: FormData) {
  const to = back(f, "/dashboard/resources/certifications");
  const c = await context();
  if (!c || !isStaff(c.role)) done(to, { error: "Only managers and admins can change this." });
  const pairs = f
    .getAll("req")
    .map((v) => String(v).split("|"))
    .filter((p) => p.length === 2 && p[0] && p[1])
    .map(([code, certification_id]) => ({ organization_id: c.orgId, action_type_code: code, certification_id }));
  const { error: delError } = await c.db.from("service_type_certifications").delete().eq("organization_id", c.orgId);
  if (delError) done(to, { error: "Couldn't save the requirements." });
  if (pairs.length) {
    const { error } = await c.db.from("service_type_certifications").insert(pairs);
    if (error) done(to, { error: "Couldn't save the requirements." });
  }
  done(to, { success: "Requirements saved" });
}

/** Staff set a technician's base (home or depot): geocoded to coordinates. */
export async function setTechnicianBase(f: FormData) {
  const id = text(f, "id");
  const to = back(f, `/dashboard/resources/technicians/${id}`);
  const c = await context();
  if (!c || c.role !== "admin") done(to, { error: "Only admins can change a technician's details." });
  const address = text(f, "base_address");
  let lat: number | null = null;
  let lng: number | null = null;
  if (address) {
    const hit = await geocode({ address });
    if (!hit) done(to, { error: "Couldn't find that address. Try street, postcode and city." });
    ({ lat, lng } = hit);
  }
  const { data, error } = await c.db
    .from("profiles")
    .update({ base_address: address || null, base_lat: lat, base_lng: lng })
    .eq("id", id)
    .eq("organization_id", c.orgId)
    .select("id");
  if (error || !data?.length) done(to, { error: "Couldn't save the base." });
  done(to, { success: address ? "Base located" : "Base cleared" });
}

/** The technician app reports where they are. No redirect: called from the browser. */
export async function setMyPosition(lat: number, lng: number): Promise<{ ok: boolean }> {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc("set_my_position", { p_lat: lat, p_lng: lng });
  if (error) console.error("setMyPosition failed:", error.message);
  revalidatePath("/technician/me");
  return { ok: !error };
}
