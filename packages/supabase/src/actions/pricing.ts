"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";
import { TIERS } from "../pricing";

const PAGE = "/dashboard/pricing";

async function context() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: me } = await db.from("profiles").select("organization_id, role").eq("id", user.id).single();
  if (!me?.organization_id || (me.role !== "admin" && me.role !== "manager")) return null;
  return { db, orgId: me.organization_id as string };
}

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function back(f: FormData, fallback: string) {
  const b = text(f, "back");
  return b.startsWith("/") && !b.startsWith("//") ? b : fallback;
}
function done(path: string, msg: { success?: string; error?: string }): never {
  const [p, qs] = path.split("?");
  revalidatePath(p);
  const params = new URLSearchParams(qs ?? "");
  params.delete("success");
  params.delete("error");
  if (msg.error) params.set("error", msg.error);
  else params.set("success", msg.success ?? "Saved");
  redirect(`${p}?${params}`);
}
/** "12,50" or "12.5" euros → cents; empty → null. */
function cents(raw: string): number | null | "bad" {
  const s = raw.replace(/\s|€/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return "bad";
  return Math.round(n * 100);
}
function num(raw: string): number | null | "bad" {
  const s = raw.replace(",", ".").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : "bad";
}

/** The standard list, created on first use. */
export async function ensureStandardList(): Promise<string | null> {
  const c = await context();
  if (!c) return null;
  const { data: found } = await c.db.from("price_lists").select("id").eq("organization_id", c.orgId).eq("kind", "standard").maybeSingle();
  if (found) return found.id;
  const { data } = await c.db.from("price_lists").insert({ organization_id: c.orgId, kind: "standard" }).select("id").single();
  return data?.id ?? null;
}

export async function createClientList(f: FormData) {
  const c = await context();
  if (!c) done(PAGE, { error: "Only managers and admins can change prices." });
  const client = text(f, "client_org_id");
  if (!client) done(PAGE, { error: "Pick a client." });
  const { data, error } = await c.db
    .from("price_lists")
    .insert({ organization_id: c.orgId, kind: "client", client_org_id: client })
    .select("id")
    .single();
  if (error) done(PAGE, { error: error.code === "23505" ? "That client already has a price list." : "Couldn't create the price list." });
  done(`${PAGE}?list=${data.id}`, { success: "Price list created. Fill in only the prices you negotiated." });
}

export async function deleteClientList(f: FormData) {
  const c = await context();
  if (!c) done(PAGE, { error: "Only managers and admins can change prices." });
  await c.db.from("price_lists").delete().eq("id", text(f, "id")).eq("kind", "client").eq("organization_id", c.orgId);
  done(PAGE, { success: "Price list deleted: that client now pays standard prices" });
}

/**
 * Save a whole price list grid. Fields:
 *   p:{code}:{tier}  price in euros
 *   xp:{extraId}     extra price in euros      xi:{extraId}  included quantity
 * An empty cell removes the price (a client list then falls back to standard).
 */
export async function savePriceList(f: FormData) {
  const listId = text(f, "list_id");
  const to = back(f, `${PAGE}?list=${listId}`);
  const c = await context();
  if (!c) done(to, { error: "Only managers and admins can change prices." });
  const { data: list } = await c.db.from("price_lists").select("id").eq("id", listId).eq("organization_id", c.orgId).maybeSingle();
  if (!list) done(to, { error: "Price list not found." });

  const prices: { price_list_id: string; action_type_code: string; tier: string; price_cents: number }[] = [];
  const extras = new Map<string, { price_cents: number | null; included: number | null }>();
  for (const [k, v] of f.entries()) {
    const val = String(v);
    if (k.startsWith("p:")) {
      const [, code, tier] = k.split(":");
      if (!code || !(TIERS as readonly string[]).includes(tier)) continue;
      const ct = cents(val);
      if (ct === "bad") done(to, { error: `"${val}" isn't a price.` });
      if (ct != null) prices.push({ price_list_id: listId, action_type_code: code, tier, price_cents: ct });
    } else if (k.startsWith("xp:") || k.startsWith("xi:")) {
      const id = k.slice(3);
      const cur = extras.get(id) ?? { price_cents: null, included: null };
      if (k.startsWith("xp:")) {
        const ct = cents(val);
        if (ct === "bad") done(to, { error: `"${val}" isn't a price.` });
        cur.price_cents = ct;
      } else {
        const n = num(val);
        if (n === "bad") done(to, { error: `"${val}" isn't a quantity.` });
        cur.included = n;
      }
      extras.set(id, cur);
    }
  }

  const { error: e1 } = await c.db.from("price_list_prices").delete().eq("price_list_id", listId);
  const { error: e2 } = await c.db.from("price_list_extras").delete().eq("price_list_id", listId);
  if (e1 || e2) done(to, { error: "Couldn't save the prices." });
  if (prices.length) {
    const { error } = await c.db.from("price_list_prices").insert(prices);
    if (error) done(to, { error: "Couldn't save the prices." });
  }
  const extraRows = [...extras.entries()]
    .filter(([, e]) => e.price_cents != null || e.included != null)
    .map(([extra_id, e]) => ({ price_list_id: listId, extra_id, ...e }));
  if (extraRows.length) {
    const { error } = await c.db.from("price_list_extras").insert(extraRows);
    if (error) done(to, { error: "Couldn't save the extras." });
  }
  await c.db.from("price_lists").update({ updated_at: new Date().toISOString() }).eq("id", listId);
  done(to, { success: "Prices saved" });
}

export async function saveExtra(f: FormData) {
  const to = back(f, `${PAGE}?tab=extras`);
  const c = await context();
  if (!c) done(to, { error: "Only managers and admins can change prices." });
  const id = text(f, "id");
  const counting = text(f, "counting");
  const row = {
    name: text(f, "name"),
    unit: text(f, "unit") || "unit",
    counting: ["on_site_time", "travel_distance", "manual"].includes(counting) ? counting : "manual",
    description: text(f, "description"),
  };
  if (!row.name) done(to, { error: "Give the extra a name." });
  const { error } = id
    ? await c.db.from("extras").update(row).eq("id", id).eq("organization_id", c.orgId)
    : await c.db.from("extras").insert({ ...row, organization_id: c.orgId });
  if (error) done(to, { error: error.code === "23505" ? "There's already an extra with that name." : "Couldn't save the extra." });
  done(to, { success: id ? "Extra saved" : "Extra added: set its price on each list" });
}

export async function deleteExtra(f: FormData) {
  const to = back(f, `${PAGE}?tab=extras`);
  const c = await context();
  if (!c) done(to, { error: "Only managers and admins can change prices." });
  await c.db.from("extras").delete().eq("id", text(f, "id")).eq("organization_id", c.orgId);
  done(to, { success: "Extra deleted" });
}

/** Staff add an extra to a job by hand ("an extra stop", "a part kit"). */
export async function addJobExtra(f: FormData) {
  const actionId = text(f, "action_id");
  const to = back(f, `/dashboard/actions/${actionId}`);
  const c = await context();
  if (!c) done(to, { error: "Only managers and admins can change prices." });
  const q = num(text(f, "quantity") || "1");
  if (q === "bad" || !q) done(to, { error: "Give a quantity above zero." });
  const { error } = await c.db
    .from("action_extras")
    .insert({ organization_id: c.orgId, action_id: actionId, extra_id: text(f, "extra_id"), quantity: q });
  if (error) done(to, { error: "Couldn't add the extra." });
  done(to, { success: "Extra added" });
}

export async function removeJobExtra(f: FormData) {
  const actionId = text(f, "action_id");
  const to = back(f, `/dashboard/actions/${actionId}`);
  const c = await context();
  if (!c) done(to, { error: "Only managers and admins can change prices." });
  await c.db.from("action_extras").delete().eq("id", text(f, "id")).eq("organization_id", c.orgId);
  done(to, { success: "Extra removed" });
}
