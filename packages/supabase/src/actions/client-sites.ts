"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";

/**
 * A client managing its own sites and the equipment on them, from the client
 * portal. Rows live in the client's own organisation, as the ones created by
 * a request do; RLS (003) lets the client's admin profile write them.
 */

export type SiteFormState = {
  error?: string;
  values?: Record<string, string>;
};

const ASSET_STATUSES = ["available", "deployed", "in_maintenance", "retired"];

function pick(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function values(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") out[k] = v;
  return out;
}

async function clientContext() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/client/signin");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("organization_id, account_type")
    .eq("id", user.id)
    .single();
  if (!profile?.organization_id || profile.account_type !== "client") {
    redirect("/client/signin");
  }
  return { db, userId: user.id, orgId: profile.organization_id as string };
}

function saveFailed(what: string, error: { message?: string } | null, formData: FormData) {
  console.error(`client-sites: ${what} failed:`, error?.message ?? "no row returned");
  return {
    error: "We couldn't save that. Your details are still here — please try again.",
    values: values(formData),
  };
}

export async function saveClientLocation(
  _prev: SiteFormState,
  formData: FormData,
): Promise<SiteFormState> {
  const { db, userId, orgId } = await clientContext();
  const id = pick(formData, "id");

  const row = {
    name: pick(formData, "name"),
    address: pick(formData, "address"),
    city: pick(formData, "city"),
    state: pick(formData, "state"),
    zip_code: pick(formData, "zip_code"),
    country: pick(formData, "country") || "FR",
    contact_name: pick(formData, "contact_name") || null,
    contact_phone: pick(formData, "contact_phone") || null,
    access_instructions: pick(formData, "access_instructions") || null,
  };
  if (!row.name || !row.address || !row.city || !row.state || !row.zip_code) {
    return {
      error: "Name, address, city, region and postcode are required.",
      values: values(formData),
    };
  }

  if (id) {
    const { data, error } = await db
      .from("locations")
      .update(row)
      .eq("id", id)
      .eq("organization_id", orgId)
      .select("id")
      .maybeSingle();
    if (error || !data) return saveFailed("location update", error, formData);
  } else {
    const { error } = await db
      .from("locations")
      .insert({ ...row, organization_id: orgId, created_by: userId });
    if (error) return saveFailed("location insert", error, formData);
  }

  revalidatePath("/client/locations");
  redirect(`/client/locations?success=${encodeURIComponent(id ? "Location updated" : "Location added")}`);
}

export async function saveClientAsset(
  _prev: SiteFormState,
  formData: FormData,
): Promise<SiteFormState> {
  const { db, userId, orgId } = await clientContext();
  const id = pick(formData, "id");
  const status = pick(formData, "status");

  const row = {
    name: pick(formData, "name"),
    location_id: pick(formData, "location_id") || null,
    manufacturer: pick(formData, "manufacturer") || null,
    model: pick(formData, "model") || null,
    status: ASSET_STATUSES.includes(status) ? status : "deployed",
    notes: pick(formData, "notes") || null,
  };
  if (!row.name || !row.location_id) {
    return { error: "Give the equipment a name and pick its location.", values: values(formData) };
  }

  // The location must be one of the client's own.
  const { data: loc } = await db
    .from("locations")
    .select("id")
    .eq("id", row.location_id)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (!loc) return { error: "Pick one of your locations.", values: values(formData) };

  // Serial numbers are unique per organisation and required by the table, but
  // a client often doesn't know one. Blank means "make one up".
  const serial = pick(formData, "serial_number");

  if (id) {
    const { data, error } = await db
      .from("assets")
      .update({ ...row, ...(serial ? { serial_number: serial } : {}) })
      .eq("id", id)
      .eq("organization_id", orgId)
      .select("id")
      .maybeSingle();
    if (error?.code === "23505") {
      return { error: "Another asset already has that serial number.", values: values(formData) };
    }
    if (error || !data) return saveFailed("asset update", error, formData);
  } else {
    const { error } = await db.from("assets").insert({
      ...row,
      asset_type: "other",
      serial_number: serial || `ASSET-${Date.now()}`,
      organization_id: orgId,
      created_by: userId,
    });
    if (error?.code === "23505") {
      return { error: "Another asset already has that serial number.", values: values(formData) };
    }
    if (error) return saveFailed("asset insert", error, formData);
  }

  revalidatePath("/client/assets");
  revalidatePath("/client/locations");
  redirect(`/client/assets?success=${encodeURIComponent(id ? "Asset updated" : "Asset added")}`);
}
