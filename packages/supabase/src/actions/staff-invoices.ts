"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";
import { loadBillable, loadInvoiceDoc, type BillableGroup, type InvoiceDoc } from "../invoicing";

const BUCKET = "invoices";
const PAGE = "/dashboard/invoices";

export type StaffInvoice = {
  id: string;
  organization_id: string;
  organization_name: string | null;
  reference: string;
  status: "draft" | "sent" | "paid" | "void";
  amount_cents: number;
  currency: string;
  issued_on: string;
  due_on: string | null;
  paid_on: string | null;
  notes: string | null;
  has_pdf: boolean;
  is_overdue: boolean;
  /** Built from completed jobs (051), as opposed to raised by hand. */
  from_jobs: boolean;
};

export type ClientOrg = { id: string; name: string };

/**
 * Writes here rely on the fox_staff RLS policy (migration 037), which is the
 * only thing that can insert or update an invoice. Redirecting non-staff away
 * is a courtesy so they get the dashboard rather than a silent no-op.
 */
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
    .select("fox_staff, role, organization_id")
    .eq("id", user.id)
    .single();
  if (!profile?.fox_staff) redirect("/dashboard");

  return {
    db,
    userId: user.id,
    orgId: profile.organization_id as string,
    isManager: profile.role === "admin" || profile.role === "manager",
  };
}

/** The organisations an invoice can be raised against. */
export async function getClientOrganizations(): Promise<ClientOrg[]> {
  const { db } = await requireFoxStaff();

  // Same derivation as getAllClientRequests: a client org is one whose
  // members signed up as clients. There is no flag on organizations itself.
  const { data: profiles } = await db
    .from("profiles")
    .select("organization_id")
    .eq("account_type", "client")
    .not("organization_id", "is", null);

  const ids = [
    ...new Set(
      (profiles ?? [])
        .map((p: { organization_id: string }) => p.organization_id)
        .filter(Boolean)
    ),
  ];
  if (ids.length === 0) return [];

  const { data: orgs } = await db
    .from("organizations")
    .select("id, name")
    .in("id", ids)
    .order("name");

  return (orgs ?? []) as ClientOrg[];
}

export async function getStaffInvoices(): Promise<StaffInvoice[]> {
  const { db } = await requireFoxStaff();

  const { data } = await db
    .from("invoices")
    // Everything, so the page keeps working until 051 adds its columns.
    .select("*, organization:organizations(name)")
    .order("issued_on", { ascending: false });

  const today = new Date().toISOString().slice(0, 10);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((row: any) => ({
    id: row.id,
    organization_id: row.organization_id,
    organization_name: row.organization?.name ?? null,
    reference: row.reference,
    status: row.status,
    amount_cents: Number(row.amount_cents),
    currency: row.currency,
    issued_on: row.issued_on,
    due_on: row.due_on,
    paid_on: row.paid_on,
    notes: row.notes,
    has_pdf: !!row.pdf_path,
    is_overdue: row.status === "sent" && !!row.due_on && row.due_on < today,
    from_jobs: !!row.from_jobs,
  }));
}

export async function createInvoice(formData: FormData) {
  const orgId = (formData.get("organization_id") as string) || "";
  const reference = ((formData.get("reference") as string) || "").trim();
  const amountRaw = ((formData.get("amount") as string) || "").trim();
  const currency = ((formData.get("currency") as string) || "EUR").trim();
  const issuedOn = (formData.get("issued_on") as string) || "";
  const dueOn = ((formData.get("due_on") as string) || "").trim();
  const notes = ((formData.get("notes") as string) || "").trim();
  const send = formData.get("send") === "on";
  const pdf = formData.get("pdf") as File | null;

  const fail = (message: string) =>
    redirect(`${PAGE}?error=${encodeURIComponent(message)}`);

  if (!orgId) fail("Choose the client this invoice is for.");
  if (!reference) fail("Give the invoice a reference.");
  if (!issuedOn) fail("Set an issue date.");

  // Money arrives as a decimal string from a number input. Rounding at cent
  // scale keeps 12.34 from landing as 1233.
  const amount = Number(amountRaw);
  if (!Number.isFinite(amount) || amount < 0) {
    fail("Enter the amount as a positive number.");
  }
  const amountCents = Math.round(amount * 100);

  if (dueOn && dueOn < issuedOn) {
    fail("The due date cannot be before the issue date.");
  }

  const { db } = await requireFoxStaff();

  let pdfPath: string | null = null;
  if (pdf && pdf.size > 0) {
    if (pdf.type !== "application/pdf") fail("The invoice file must be a PDF.");
    if (pdf.size > 16_777_216) fail("That PDF is over 16 MB.");

    const safe = pdf.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100);
    pdfPath = `${orgId}/${crypto.randomUUID()}-${safe}`;

    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(pdfPath, pdf, { contentType: pdf.type, upsert: false });

    if (uploadError) fail(`Could not upload the PDF: ${uploadError.message}`);
  }

  const { error } = await db.from("invoices").insert({
    organization_id: orgId,
    reference,
    status: send ? "sent" : "draft",
    amount_cents: amountCents,
    currency: currency.toUpperCase(),
    issued_on: issuedOn,
    due_on: dueOn || null,
    notes: notes || null,
    pdf_path: pdfPath,
  });

  if (error) {
    if (pdfPath) await db.storage.from(BUCKET).remove([pdfPath]);
    fail(
      error.code === "23505"
        ? `There is already an invoice numbered ${reference} for that client.`
        : `Could not save the invoice: ${error.message}`
    );
  }

  revalidatePath(PAGE);
  redirect(
    `${PAGE}?success=${encodeURIComponent(
      send ? `${reference} raised and sent` : `${reference} saved as a draft`
    )}`
  );
}

/**
 * Move an invoice between states. paid_on is set and cleared here rather than
 * by the caller, because the table's check constraint requires it to agree
 * with status and a form has no business deciding that.
 */
export async function setInvoiceStatus(formData: FormData) {
  const id = formData.get("id") as string;
  const status = formData.get("status") as StaffInvoice["status"];

  const fail = (message: string) =>
    redirect(`${PAGE}?error=${encodeURIComponent(message)}`);

  if (!["draft", "sent", "paid", "void"].includes(status)) {
    fail("Unknown invoice status.");
  }

  const { db } = await requireFoxStaff();

  // Invoices built from jobs are numbered, frozen and released by the
  // database; only paid and unpaid are plain updates.
  const { data: current } = await db.from("invoices").select("*").eq("id", id).maybeSingle();
  if (current?.from_jobs) {
    if (status === "draft" || (status === "sent" && current.status === "void")) {
      fail("A sent invoice can't go back to draft. Cancel it and create a new one.");
    }
    if (status === "paid" && current.status !== "sent") fail("Send the invoice before marking it paid.");
    if (status === "void" || (status === "sent" && current.status === "draft")) {
      const send = status === "sent";
      const { data: result, error: rpcError } = await db.rpc(send ? "send_job_invoice" : "cancel_job_invoice", { p_id: id });
      if (rpcError) {
        const where = `${PAGE}/${id}`;
        redirect(`${where}?error=${encodeURIComponent(rpcError.message)}`);
      }
      revalidatePath(PAGE);
      const said = send
        ? `${result} sent: the client can see it in their portal`
        : result === "deleted"
          ? "Draft deleted, its jobs can be invoiced again"
          : `${current.reference} cancelled, its jobs can be invoiced again`;
      redirect(`${PAGE}?success=${encodeURIComponent(said)}`);
    }
  }

  const { error } = await db
    .from("invoices")
    .update({
      status,
      paid_on: status === "paid" ? new Date().toISOString().slice(0, 10) : null,
    })
    .eq("id", id);

  if (error) fail(`Could not update the invoice: ${error.message}`);

  const LABEL: Record<string, string> = {
    draft: "moved back to draft",
    sent: "marked as awaiting payment",
    paid: "marked paid",
    void: "cancelled",
  };

  revalidatePath(PAGE);
  redirect(`${PAGE}?success=${encodeURIComponent(`Invoice ${LABEL[status]}`)}`);
}

export async function downloadStaffInvoice(formData: FormData) {
  const id = formData.get("id") as string;
  const { db } = await requireFoxStaff();

  const { data: invoice } = await db
    .from("invoices")
    .select("pdf_path")
    .eq("id", id)
    .maybeSingle();

  if (!invoice?.pdf_path) redirect(`${PAGE}?error=There+is+no+PDF+for+that+invoice`);

  const { data: signed, error } = await db.storage
    .from(BUCKET)
    .createSignedUrl(invoice.pdf_path, 60);

  if (error || !signed?.signedUrl) {
    redirect(
      `${PAGE}?error=${encodeURIComponent(error?.message ?? "Could not open that invoice")}`
    );
  }

  redirect(signed.signedUrl);
}

// ── Invoices from completed jobs (migration 051) ─────────────────────────

/** Completed jobs still to bill, by client and month. Null before 051. */
export async function getBillable(): Promise<BillableGroup[] | null> {
  const { db, orgId, isManager } = await requireFoxStaff();
  return isManager ? loadBillable(db, orgId) : [];
}

export async function getStaffInvoiceDoc(id: string): Promise<(InvoiceDoc & { client_name: string }) | null> {
  const { db, orgId, isManager } = await requireFoxStaff();
  const doc = await loadInvoiceDoc(db, id);
  if (!doc) return null;
  const { data: org } = await db.from("organizations").select("name").eq("id", doc.organization_id).maybeSingle();
  const client_name = org?.name ?? "Client";
  if (doc.status !== "draft" || !isManager) return { ...doc, client_name };
  // A draft shows today's billing details; sending it freezes them.
  const { data: profiles } = await db.from("billing_profiles").select("*").in("organization_id", [orgId, doc.organization_id]);
  const party = (orgOf: string, fallback: string) => {
    const p = (profiles ?? []).find((x: { organization_id: string }) => x.organization_id === orgOf);
    return {
      name: p?.legal_name || fallback,
      address: p?.address ?? "",
      siret: p?.siret ?? "",
      vat_number: p?.vat_number ?? "",
      email: p?.email ?? "",
      payment_details: p?.payment_details ?? "",
    };
  };
  return { ...doc, client_name, seller: party(orgId, "FoxNetwork"), buyer: party(doc.organization_id, client_name) };
}

/** Prices are worked out again here: the form only says which jobs. */
export async function createJobInvoice(formData: FormData) {
  const clientId = String(formData.get("client_id") ?? "");
  const period = String(formData.get("period") ?? "");
  const chosen = new Set(formData.getAll("job").map(String));
  const tab = `${PAGE}?tab=to-invoice`;
  const fail = (message: string): never => redirect(`${tab}&error=${encodeURIComponent(message)}`);
  if (chosen.size === 0) fail("Tick at least one job to invoice.");

  const { db, orgId, isManager } = await requireFoxStaff();
  if (!isManager) fail("Only admins and managers can create invoices.");
  const groups = await loadBillable(db, orgId, { clientId, period });
  const jobs = groups?.[0]?.jobs.filter((j) => chosen.has(j.id)) ?? [];
  if (jobs.length !== chosen.size) fail("Some of those jobs have just been invoiced or changed. Check the list and try again.");

  const { data: id, error } = await db.rpc("create_job_invoice", {
    p_client: clientId,
    p_period: period,
    p_jobs: jobs.map((j) => j.id),
    p_lines: jobs.flatMap((j) => j.lines),
  });
  if (error) fail(error.code === "23505" ? "One of those jobs has just been invoiced." : error.message);
  revalidatePath(PAGE);
  redirect(`${PAGE}/${id}?success=${encodeURIComponent("Draft created. Check it, then send it.")}`);
}

export type BillingProfile = {
  organization_id: string;
  legal_name: string;
  address: string;
  siret: string;
  vat_number: string;
  email: string;
  payment_details: string;
  payment_terms_days: number;
  vat_rate: number;
  sla_credit_pct: number;
};

/** Every saved profile, and which organization is Fox's own. */
export async function getBillingProfiles(): Promise<{ ownOrgId: string; canEdit: boolean; profiles: BillingProfile[] }> {
  const { db, orgId, isManager } = await requireFoxStaff();
  const { data } = isManager ? await db.from("billing_profiles").select("*") : { data: [] };
  return { ownOrgId: orgId, canEdit: isManager, profiles: (data ?? []) as BillingProfile[] };
}

export async function saveBillingProfile(formData: FormData) {
  const { db, isManager } = await requireFoxStaff();
  const org = String(formData.get("organization_id") ?? "");
  const back = `${PAGE}?tab=billing&org=${encodeURIComponent(org)}`;
  const fail = (message: string): never => redirect(`${back}&error=${encodeURIComponent(message)}`);
  if (!isManager) fail("Only admins and managers can change billing details.");
  const text = (k: string) => String(formData.get(k) ?? "").trim().slice(0, 1000);

  const row: Record<string, unknown> = {
    organization_id: org,
    legal_name: text("legal_name"),
    address: text("address"),
    siret: text("siret"),
    vat_number: text("vat_number"),
    email: text("email"),
  };
  if (formData.has("payment_details")) row.payment_details = text("payment_details");
  for (const [key, label, max] of [
    ["payment_terms_days", "Payment terms", 120],
    ["vat_rate", "VAT", 100],
    ["sla_credit_pct", "The SLA credit", 100],
  ] as const) {
    if (!formData.has(key)) continue;
    const raw = text(key).replace(",", ".");
    const n = Number(raw);
    if (!raw || !Number.isFinite(n) || n < 0 || n > max) fail(`${label} must be a number from 0 to ${max}.`);
    row[key] = key === "payment_terms_days" ? Math.round(n) : n;
  }
  const { error } = await db.from("billing_profiles").upsert(row, { onConflict: "organization_id" });
  if (error) fail(`Could not save: ${error.message}`);
  revalidatePath(PAGE);
  redirect(`${back}&success=${encodeURIComponent("Billing details saved")}`);
}
