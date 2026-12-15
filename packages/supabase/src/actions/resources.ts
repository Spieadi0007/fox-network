"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerClient } from "../client/server";

// Stage 4 resources: teams, certifications, technician details, vans and
// their stock. Every action is a plain form action that comes back to the
// page it was posted from with ?success= or ?error=.

type Db = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any;
  orgId: string;
  userId: string;
};

async function context(): Promise<Db | null> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single();
  if (!profile?.organization_id) return null;
  return { db, orgId: profile.organization_id, userId: user.id };
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const optId = (f: FormData, k: string) => text(f, k) || null;
const optNum = (f: FormData, k: string) => {
  const v = text(f, k);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function back(f: FormData, fallback: string) {
  const b = text(f, "back");
  return b.startsWith("/") ? b : fallback;
}

function done(path: string, msg: { success?: string; error?: string }): never {
  const [p] = path.split("?");
  revalidatePath(p);
  const q = msg.error ? `error=${encodeURIComponent(msg.error)}` : `success=${encodeURIComponent(msg.success ?? "Saved")}`;
  redirect(`${p}?${q}`);
}

function friendly(error: { code?: string; message?: string } | null, what: string) {
  if (!error) return null;
  if (error.code === "23505") return `That ${what} already exists.`;
  if (error.code === "42501" || /row-level security/i.test(error.message ?? ""))
    return "Only admins and managers can change this.";
  return error.message ?? "Something went wrong.";
}

// ---------------------------------------------------------------- teams

export async function saveTeam(f: FormData) {
  const to = back(f, "/dashboard/resources/teams");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const name = text(f, "name");
  if (!name) done(to, { error: "Give the team a name." });
  const id = optId(f, "id");
  const row = { organization_id: c.orgId, name, zone: text(f, "zone"), lead_id: optId(f, "lead_id") };
  const { error } = id
    ? await c.db.from("teams").update(row).eq("id", id)
    : await c.db.from("teams").insert(row);
  const e = friendly(error, "team");
  done(to, e ? { error: e } : { success: id ? "Team saved" : "Team added" });
}

export async function deleteTeam(f: FormData) {
  const to = back(f, "/dashboard/resources/teams");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const { error } = await c.db.from("teams").delete().eq("id", text(f, "id"));
  const e = friendly(error, "team");
  done(to, e ? { error: e } : { success: "Team removed" });
}

// ---------------------------------------------------------------- certifications

const REQUIRED_BY = ["law", "manufacturer", "client", "internal"];

export async function saveCertification(f: FormData) {
  const to = back(f, "/dashboard/resources/certifications");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const name = text(f, "name");
  if (!name) done(to, { error: "Give the certification a name." });
  const requiredBy = text(f, "required_by");
  const months = optNum(f, "validity_months");
  const id = optId(f, "id");
  const row = {
    organization_id: c.orgId,
    name,
    issuer: text(f, "issuer"),
    validity_months: months && months > 0 ? Math.round(months) : null,
    required_by: REQUIRED_BY.includes(requiredBy) ? requiredBy : "law",
    description: text(f, "description"),
  };
  const { error } = id
    ? await c.db.from("certifications").update(row).eq("id", id)
    : await c.db.from("certifications").insert(row);
  const e = friendly(error, "certification");
  done(to, e ? { error: e } : { success: id ? "Certification saved" : "Certification added" });
}

export async function deleteCertification(f: FormData) {
  const to = back(f, "/dashboard/resources/certifications");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const { error } = await c.db.from("certifications").delete().eq("id", text(f, "id"));
  const e = friendly(error, "certification");
  done(to, e ? { error: e } : { success: "Certification removed" });
}

// ---------------------------------------------------------------- technicians

export async function updateTechnician(f: FormData) {
  const id = text(f, "id");
  const to = back(f, `/dashboard/resources/technicians/${id}`);
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const availability = text(f, "availability");
  const radius = optNum(f, "max_radius_km");
  const { data, error } = await c.db
    .from("profiles")
    .update({
      availability: availability === "off" ? "off" : "available",
      team_id: optId(f, "team_id"),
      phone: text(f, "phone") || null,
      max_radius_km: radius && radius > 0 ? Math.round(radius) : null,
    })
    .eq("id", id)
    .eq("organization_id", c.orgId)
    .select("id");
  if (!error && (!data || data.length === 0)) done(to, { error: "Only admins can change a technician's details." });

  // The van is stored on the warehouse: free this technician's old one, give them the new one.
  const vanId = optId(f, "van_id");
  if (!error) {
    await c.db.from("warehouses").update({ driver_id: null }).eq("driver_id", id).eq("kind", "van");
    if (vanId) {
      const { error: vanError } = await c.db.from("warehouses").update({ driver_id: id }).eq("id", vanId);
      if (vanError) done(to, { error: friendly(vanError, "van") ?? "Couldn't assign the van." });
    }
  }
  const e = friendly(error, "technician");
  done(to, e ? { error: e } : { success: "Technician saved" });
}

export async function addTechnicianCertification(f: FormData) {
  const techId = text(f, "technician_id");
  const to = back(f, `/dashboard/resources/technicians/${techId}`);
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const certId = text(f, "certification_id");
  if (!certId) done(to, { error: "Pick a certification." });

  // No expiry given: use the certification's usual validity from today.
  let expires = text(f, "expires_on") || null;
  if (!expires) {
    const { data: cert } = await c.db.from("certifications").select("validity_months").eq("id", certId).single();
    if (cert?.validity_months) {
      const d = new Date();
      d.setMonth(d.getMonth() + cert.validity_months);
      expires = d.toISOString().slice(0, 10);
    }
  }
  const { error } = await c.db
    .from("technician_certifications")
    .upsert(
      { organization_id: c.orgId, technician_id: techId, certification_id: certId, expires_on: expires },
      { onConflict: "technician_id,certification_id" },
    );
  const e = friendly(error, "certification");
  done(to, e ? { error: e } : { success: "Certification recorded" });
}

export async function removeTechnicianCertification(f: FormData) {
  const to = back(f, "/dashboard/resources/technicians");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const { error } = await c.db.from("technician_certifications").delete().eq("id", text(f, "id"));
  const e = friendly(error, "certification");
  done(to, e ? { error: e } : { success: "Certification removed" });
}

// ---------------------------------------------------------------- vans and warehouses

export async function saveWarehouse(f: FormData) {
  const id = optId(f, "id");
  const to = back(f, id ? `/dashboard/resources/vans/${id}` : "/dashboard/resources/vans");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const name = text(f, "name");
  if (!name) done(to, { error: "Give it a name." });
  const kind = text(f, "kind") === "warehouse" ? "warehouse" : "van";
  const row = {
    organization_id: c.orgId,
    name,
    kind,
    plate: kind === "van" ? text(f, "plate") : "",
    driver_id: kind === "van" ? optId(f, "driver_id") : null,
    team_id: optId(f, "team_id"),
  };
  if (id) {
    const { error } = await c.db.from("warehouses").update(row).eq("id", id);
    const e = friendly(error, "van for that technician");
    done(to, e ? { error: e } : { success: "Saved" });
  }
  const { data, error } = await c.db.from("warehouses").insert(row).select("id").single();
  const e = friendly(error, "van for that technician");
  if (e || !data) done(to, { error: e ?? "Couldn't add it." });
  done(`/dashboard/resources/vans/${data.id}`, { success: kind === "van" ? "Van added" : "Warehouse added" });
}

export async function deleteWarehouse(f: FormData) {
  const c = await context();
  const to = "/dashboard/resources/vans";
  if (!c) done(to, { error: "Not signed in." });
  const { error } = await c.db.from("warehouses").delete().eq("id", text(f, "id"));
  const e = friendly(error, "van");
  done(to, e ? { error: e } : { success: "Removed" });
}

export async function saveStockLine(f: FormData) {
  const warehouseId = text(f, "warehouse_id");
  const to = back(f, `/dashboard/resources/vans/${warehouseId}`);
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const partId = text(f, "part_id");
  if (!partId) done(to, { error: "Pick a spare part." });
  const qty = optNum(f, "quantity") ?? 0;
  const min = optNum(f, "min_quantity") ?? 0;
  if (qty < 0 || min < 0) done(to, { error: "Quantities can't be negative." });
  const { error } = await c.db
    .from("warehouse_stock")
    .upsert(
      { organization_id: c.orgId, warehouse_id: warehouseId, part_id: partId, quantity: qty, min_quantity: min },
      { onConflict: "warehouse_id,part_id" },
    );
  const e = friendly(error, "part");
  done(to, e ? { error: e } : { success: "Stock updated" });
}

export async function removeStockLine(f: FormData) {
  const to = back(f, "/dashboard/resources/vans");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const { error } = await c.db.from("warehouse_stock").delete().eq("id", text(f, "id"));
  const e = friendly(error, "part");
  done(to, e ? { error: e } : { success: "Removed from stock" });
}

// ---------------------------------------------------------------- technician app

export async function setMyAvailability(f: FormData) {
  const to = back(f, "/technician/me");
  const c = await context();
  if (!c) done(to, { error: "Not signed in." });
  const value = text(f, "availability") === "off" ? "off" : "available";
  const { error } = await c.db.rpc("set_my_availability", { p_availability: value });
  done(to, error ? { error: error.message } : { success: value === "off" ? "You're off: no new jobs" : "You're available" });
}
