"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";
import { autoDispatch } from "../dispatch";
import { basePrice, loadPriceBook } from "../pricing";
import type { ActionType, Priority } from "../types";

/**
 * Every client request across all client organizations — for the internal
 * FoxNetwork dashboard. Relies on the fox_staff RLS read-bypass (migration
 * 021): only a profile with fox_staff = true sees other orgs' rows; everyone
 * else gets just their own org back.
 */
export async function getAllClientRequests() {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Which organizations are client orgs?
  const { data: clientProfiles } = await db
    .from("profiles")
    .select("organization_id")
    .eq("account_type", "client")
    .not("organization_id", "is", null);

  const orgIds = [
    ...new Set(
      (clientProfiles ?? [])
        .map((p: { organization_id: string }) => p.organization_id)
        .filter(Boolean),
    ),
  ];
  if (orgIds.length === 0) return { data: [], error: null };

  const { data, error } = await db
    .from("actions")
    .select(
      "id, name, status, approval_status, priority, category, estimated_cost, description, created_at, organization_id, location:locations(name, city), organization:organizations(name)",
    )
    .in("organization_id", orgIds)
    .order("created_at", { ascending: false });

  return { data: data ?? [], error };
}

async function requireFoxStaff() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("organization_id, fox_staff, role")
    .eq("id", user.id)
    .single();
  if (!profile?.fox_staff) redirect("/dashboard");
  return { db, userId: user.id, orgId: profile.organization_id as string };
}

/** Reject a client request — just marks it. */
export async function rejectRequest(formData: FormData) {
  const requestId = pick(formData, "request_id");
  if (!requestId) redirect("/dashboard/requests");
  const { db } = await requireFoxStaff();
  await db
    .from("actions")
    .update({ approval_status: "rejected" })
    .eq("id", requestId);
  revalidatePath("/dashboard/requests");
  redirect("/dashboard/requests?done=Request+rejected");
}

/**
 * Approve a client request: mark it approved and spin up the operational
 * location + project + action in our own org so a technician can be assigned.
 */
export async function approveRequest(formData: FormData) {
  const requestId = pick(formData, "request_id");
  if (!requestId) redirect("/dashboard/requests");
  const { db, userId, orgId } = await requireFoxStaff();

  const { data: req } = await db
    .from("actions")
    .select(
      "id, name, description, action_type, priority, estimated_cost, category, location:locations(name, address, city, state, zip_code, country), organization:organizations(name)",
    )
    .eq("id", requestId)
    .single();

  if (!req) redirect("/dashboard/requests?done=Request+not+found");

  const loc = (req.location as Record<string, unknown> | null) ?? {};
  const clientName = (req.organization as { name?: string } | null)?.name ?? "";

  // 1) Location in our org
  const { data: location } = await db
    .from("locations")
    .insert({
      name: (loc.name as string) || req.name,
      address: (loc.address as string) || "—",
      city: (loc.city as string) || "—",
      state: (loc.state as string) || "—",
      zip_code: (loc.zip_code as string) || "—",
      country: (loc.country as string) || "FR",
      client: clientName,
      organization_id: orgId,
      created_by: userId,
    })
    .select("id")
    .single();

  // 2) Project
  const today = new Date().toISOString().slice(0, 10);
  const { data: project } = await db
    .from("projects")
    .insert({
      name: req.name,
      location_id: location?.id,
      project_type: "maintenance",
      status: "planned",
      priority: req.priority,
      start_date: today,
      organization_id: orgId,
      created_by: userId,
    })
    .select("id")
    .single();

  // 3) Action (the dispatchable job)
  const { data: job, error: jobError } = await db.from("actions").insert({
    name: req.name,
    description: req.description,
    project_id: project?.id,
    location_id: location?.id,
    action_type: req.action_type,
    status: "pending",
    priority: req.priority,
    estimated_cost: req.estimated_cost,
    category: req.category,
    approval_status: "approved",
    // Points back at the client's request, so the job's progress is copied
    // onto it and the client can follow it (migration 042).
    client_request_id: requestId,
    organization_id: orgId,
    created_by: userId,
  }).select("id").single();
  if (jobError) {
    // Most likely approved twice: the link to the request is unique.
    console.error("approveRequest: job insert failed", jobError.message);
    redirect("/dashboard/requests?done=Could+not+approve+this+request%2C+it+may+already+have+a+job");
  }

  // Offer it straight away if the org has auto-dispatch on.
  if (job?.id) {
    try {
      await autoDispatch(db, orgId, job.id);
    } catch (e) {
      console.error("approveRequest: auto-dispatch failed", e);
    }
  }

  // 4) Mark the client's request approved (fox_staff update bypass)
  await db
    .from("actions")
    .update({ approval_status: "approved" })
    .eq("id", requestId);

  revalidatePath("/dashboard/requests");
  redirect("/dashboard/requests?done=Request+approved");
}

const PRIORITY_BY_TIER: Record<string, Priority> = {
  lazy: "low",
  standard: "medium",
  urgent: "high",
  emergency: "critical",
};

// Keep in sync with the landing page (sla-pricing.tsx) and the client
// request form (client/dashboard/new SLA_OPTIONS).
const PRICE_BY_TIER: Record<string, number> = {
  lazy: 150,
  standard: 200,
  urgent: 300,
  emergency: 420,
};

const ACTION_BY_SERVICE: Record<string, ActionType> = {
  maintenance: "maintenance",
  repair: "repair",
  inspection: "inspection",
  installation: "installation",
};

// What the client sees as the request's title: "Maintenance – LK-204", not
// the stored code. The form only offers these four.
const SERVICE_LABEL: Record<string, string> = {
  maintenance: "Maintenance",
  repair: "Repair",
  inspection: "Inspection",
  installation: "Installation",
};

/**
 * The price for a request, in euros: the client's price list, else Fox's
 * standard one, else the website price for the tier.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function listPrice(db: any, clientOrgId: string, actionType: string, priority: Priority, fallback: number) {
  try {
    const book = await loadPriceBook(db, { clientOrgId });
    if (!book.standard && !book.own) return fallback;
    return basePrice(book, actionType, priority).cents / 100;
  } catch {
    return fallback;
  }
}

function pick(formData: FormData, key: string): string {
  return ((formData.get(key) as string) ?? "").trim();
}

/**
 * What the request forms get back when a submit does not go through.
 *
 * The forms used to redirect with ?error=, which reloaded the page and threw
 * away everything the person had typed. Returning the values lets the form
 * show the message and put every field back as it was.
 */
export type RequestFormState = {
  error: string;
  values: Record<string, string>;
  /** A fresh duplicate-submission key; see submitClientRequest. */
  submissionKey?: string;
} | null;

/** Every text field of the form, so a failed submit can refill it. */
function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.startsWith("$") && key !== "submission_key") {
      values[key] = value;
    }
  });
  return values;
}

export async function submitClientRequest(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/client/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // A failed attempt hands the form a new submission key. The old one may
  // already be claimed in request_submissions, and posting it again would be
  // mistaken for a double-click and sent to the request list with nothing
  // created.
  const fail = (error: string): RequestFormState => ({
    error,
    values: formValues(formData),
    submissionKey: crypto.randomUUID(),
  });

  // The database's own wording means nothing to a client; it goes to the
  // server log, and they get a sentence they can act on.
  function saveFailed(step: string, error: { message?: string } | null) {
    console.error(`submitClientRequest: ${step} failed:`, error?.message ?? "no row returned");
    return fail(
      "We couldn't save your request. Your details are still here — please try again in a moment.",
    );
  }

  const { data: profile } = await db
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single();

  const orgId: string | undefined = profile?.organization_id;
  if (!orgId) {
    redirect("/client/signin?error=No+organization+linked+to+your+account");
  }

  const { data: org } = await db
    .from("organizations")
    .select("name, network_type")
    .eq("id", orgId)
    .single();
  const clientName = (org?.name as string) ?? "";

  const assetLabel = pick(formData, "asset_label");
  // Network type is set once at company creation (org.network_type). Fall back
  // to the form field for older orgs that pre-date that, then to "other".
  const networkType =
    (org?.network_type as string) || pick(formData, "network_type") || "other";
  const problemDescription = pick(formData, "problem_description");
  const siteName = pick(formData, "site_name") || assetLabel;
  const address = pick(formData, "address");
  const city = pick(formData, "city");
  const state = pick(formData, "state");
  const zipCode = pick(formData, "zip_code");
  const country = pick(formData, "country") || "FR";
  const serviceType = pick(formData, "service_type");
  const slaTier = pick(formData, "sla_tier");

  const missing =
    !assetLabel ||
    !address ||
    !city ||
    !state ||
    !zipCode ||
    !serviceType ||
    !slaTier;
  if (missing) {
    return fail("Please fill in all the required fields.");
  }

  const priority: Priority = PRIORITY_BY_TIER[slaTier] ?? "medium";
  const actionType: ActionType = ACTION_BY_SERVICE[serviceType] ?? "maintenance";
  const price = await listPrice(db, orgId, actionType, priority, PRICE_BY_TIER[slaTier] ?? 150);
  const serviceLabel = SERVICE_LABEL[actionType] ?? "Request";

  // Claim this submission before creating anything. The form carries a key
  // generated when it was rendered; the primary key on request_submissions
  // means only the first post of a given key gets past here. A second one —
  // the double-click the submit button cannot catch before React hydrates —
  // is sent to the request the first one made instead of creating a second
  // location, project, asset and action.
  //
  // A failure that is *not* a duplicate key is swallowed on purpose: a
  // missing table or a policy problem should not stop somebody reporting a
  // fault. The worst case then is the behaviour we already had.
  const submissionKey = pick(formData, "submission_key");
  if (submissionKey) {
    const { error: claimError } = await db
      .from("request_submissions")
      .insert({
        key: submissionKey,
        organization_id: orgId,
        created_by: user.id,
      });

    if (claimError?.code === "23505") {
      const { data: prior } = await db
        .from("request_submissions")
        .select("action_id")
        .eq("key", submissionKey)
        .maybeSingle();
      redirect(
        prior?.action_id
          ? `/client/requests/${prior.action_id}`
          : "/client/requests",
      );
    }
  }

  const { data: location, error: locError } = await db
    .from("locations")
    .insert({
      name: siteName,
      address,
      city,
      state,
      zip_code: zipCode,
      country,
      client: clientName,
      organization_id: orgId,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (locError || !location) return saveFailed("location insert", locError);

  const today = new Date().toISOString().slice(0, 10);
  const { data: project, error: projError } = await db
    .from("projects")
    .insert({
      name: `${assetLabel} – ${serviceLabel}`,
      location_id: location.id,
      project_type: "maintenance",
      status: "planned",
      priority,
      start_date: today,
      organization_id: orgId,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (projError || !project) return saveFailed("project insert", projError);

  const serial = `${networkType.toUpperCase()}-${Date.now()}`;
  const { data: asset, error: assetError } = await db
    .from("assets")
    .insert({
      name: assetLabel,
      asset_type: "other",
      serial_number: serial,
      status: "deployed",
      location_id: location.id,
      description: networkType,
      tags: [networkType],
      organization_id: orgId,
      created_by: user.id,
    })
    .select("id")
    .single();
  // Without an asset the request would have no machine attached, and the
  // technician would arrive not knowing what to look at.
  if (assetError || !asset) return saveFailed("asset insert", assetError);

  const { data: createdAction, error: actionError } = await db
    .from("actions")
    .insert({
      name: `${serviceLabel} – ${assetLabel}`,
      description: problemDescription,
      project_id: project.id,
      location_id: location.id,
      action_type: actionType,
      status: "pending",
      priority,
      estimated_cost: price,
      category: networkType,
      tags: [networkType, slaTier],
      organization_id: orgId,
      created_by: user.id,
    })
    .select("id")
    .single();
  // This is the request itself. Without it nothing was submitted, whatever
  // the redirect used to say.
  if (actionError || !createdAction) return saveFailed("action insert", actionError);

  // Link the action to its asset. Best-effort: skipped if the asset_id column
  // isn't present yet (migration 024 not applied). The request exists by
  // now, so a failure is logged rather than reported to the client.
  const { error: linkError } = await db
    .from("actions")
    .update({ asset_id: asset.id })
    .eq("id", createdAction.id);
  if (linkError) {
    console.error("submitClientRequest: linking the asset failed:", linkError.message);
  }

  // Point the claim at what it produced, so a duplicate arriving later lands
  // on the request rather than the list.
  if (submissionKey && createdAction?.id) {
    await db
      .from("request_submissions")
      .update({ action_id: createdAction.id })
      .eq("key", submissionKey);
  }

  redirect("/client/requests?success=Request+submitted");
}

/**
 * Edit an existing request — only while it's still pending. Updates the linked
 * location, asset, and action. Network type stays whatever the org is set to.
 */
export async function updateClientRequest(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/client/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const fail = (error: string): RequestFormState => ({
    error,
    values: formValues(formData),
  });

  // Every update below used to ignore its error and report success anyway,
  // so a change that never saved looked as if it had.
  function saveFailed(step: string, error: { message?: string }) {
    console.error(`updateClientRequest: ${step} failed:`, error.message);
    return fail(
      "We couldn't save your changes. Your edits are still here — please try again in a moment.",
    );
  }

  const requestId = pick(formData, "request_id");
  if (!requestId) redirect("/client/requests");

  const { data: profile } = await db
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single();
  const orgId: string | undefined = profile?.organization_id;
  if (!orgId) {
    redirect("/client/signin?error=No+organization+linked+to+your+account");
  }

  const { data: action } = await db
    .from("actions")
    .select("id, approval_status, location_id, asset_id, organization_id")
    .eq("id", requestId)
    .single();

  // Must be the client's own request and still awaiting approval.
  if (!action || action.organization_id !== orgId) {
    redirect("/client/requests");
  }
  if (action.approval_status !== "pending") {
    redirect(
      `/client/requests/${requestId}?error=This+request+can+no+longer+be+edited`,
    );
  }

  const { data: org } = await db
    .from("organizations")
    .select("network_type")
    .eq("id", orgId)
    .single();
  const networkType = (org?.network_type as string) || "other";

  const assetLabel = pick(formData, "asset_label");
  const problemDescription = pick(formData, "problem_description");
  const siteName = pick(formData, "site_name") || assetLabel;
  const address = pick(formData, "address");
  const city = pick(formData, "city");
  const state = pick(formData, "state");
  const zipCode = pick(formData, "zip_code");
  const country = pick(formData, "country") || "FR";
  const serviceType = pick(formData, "service_type");
  const slaTier = pick(formData, "sla_tier");

  const missing =
    !assetLabel ||
    !address ||
    !city ||
    !state ||
    !zipCode ||
    !serviceType ||
    !slaTier;
  if (missing) {
    return fail("Please fill in all the required fields.");
  }

  const priority: Priority = PRIORITY_BY_TIER[slaTier] ?? "medium";
  const actionType: ActionType = ACTION_BY_SERVICE[serviceType] ?? "maintenance";
  const price = await listPrice(db, orgId, actionType, priority, PRICE_BY_TIER[slaTier] ?? 200);
  const serviceLabel = SERVICE_LABEL[actionType] ?? "Request";

  if (action.location_id) {
    const { error } = await db
      .from("locations")
      .update({
        name: siteName,
        address,
        city,
        state,
        zip_code: zipCode,
        country,
      })
      .eq("id", action.location_id);
    if (error) return saveFailed("location update", error);
  }

  if (action.asset_id) {
    const { error } = await db
      .from("assets")
      .update({ name: assetLabel })
      .eq("id", action.asset_id);
    if (error) return saveFailed("asset update", error);
  }

  const { error: actionError } = await db
    .from("actions")
    .update({
      name: `${serviceLabel} – ${assetLabel}`,
      description: problemDescription,
      action_type: actionType,
      priority,
      estimated_cost: price,
      category: networkType,
      tags: [networkType, slaTier],
    })
    .eq("id", requestId);
  if (actionError) return saveFailed("request update", actionError);

  redirect(`/client/requests/${requestId}?success=Request+updated`);
}
