/**
 * Turning completed jobs into invoices: which jobs are still to bill, and the
 * lines each one puts on an invoice. The writes are database functions
 * (migration 051); this only reads and does the sums. Money is in cents.
 *
 * Not a server action: callers pass their own (RLS) client.
 */
import { SLA_TIER_LABEL, slaState } from "@fox/shared";
import { agreedCents, loadPriceBook, quoteJob, type PriceBook, type PricedJob } from "./pricing";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const DEFAULT_SLA_CREDIT_PCT = 10;

export type InvoiceLine = {
  action_id: string;
  kind: "job" | "extra" | "sla_credit";
  done_on: string;
  job_name: string;
  site: string;
  description: string;
  quantity: number;
  unit: string;
  unit_cents: number;
  amount_cents: number;
};

export type BillableJob = { id: string; name: string; site: string; doneOn: string; netCents: number; slaMissed: boolean; lines: InvoiceLine[] };
export type BillableGroup = { clientId: string; clientName: string; period: string; jobs: BillableJob[]; netCents: number };

const parisDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
/** The calendar day in Paris, "YYYY-MM-DD": what decides an invoice's month. */
export const dayInParis = (iso: string) => parisDay.format(new Date(iso));

export type CompletedJob = PricedJob & {
  id: string;
  name: string;
  status: string;
  requested_at?: string | null;
  updated_at: string;
  location?: { name?: string | null; city?: string | null } | null;
};

export function linesForJob(
  book: PriceBook,
  job: CompletedJob,
  manual: { extra_id: string; quantity: number }[],
  typeLabel: (code: string) => string,
  creditPct: number,
): InvoiceLine[] {
  const common = {
    action_id: job.id,
    done_on: dayInParis(job.actual_end ?? job.updated_at),
    job_name: job.name,
    site: [job.location?.name, job.location?.city].filter((s) => s && s !== "—").join(", "),
  };
  const quote = quoteJob(book, job, manual, typeLabel, (t) => SLA_TIER_LABEL[t] ?? t);
  const lines: InvoiceLine[] = quote.lines.map((l, i) => ({
    ...common,
    kind: i === 0 ? "job" : "extra",
    description: l.label,
    quantity: l.qty,
    unit: l.unit,
    unit_cents: l.unitCents,
    amount_cents: l.cents,
  }));
  const credit = job.actual_start && slaState(job)?.tone === "bad" ? Math.round((quote.lines[0].cents * creditPct) / 100) : 0;
  if (credit > 0) {
    lines.push({
      ...common,
      kind: "sla_credit",
      description: `SLA credit: arrived after the agreed window (−${creditPct}%)`,
      quantity: 1,
      unit: "credit",
      unit_cents: -credit,
      amount_cents: -credit,
    });
  }
  return lines;
}

/** Supabase puts `in` filters in the URL, so long id lists go in batches. */
async function inBatches<T>(ids: string[], load: (batch: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await load(ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

/**
 * Completed jobs not on an invoice yet, grouped by client and month. Only jobs
 * that came from a client's request have someone to bill. Null before 051.
 */
export async function loadBillable(db: Db, orgId: string, only?: { clientId: string; period: string }): Promise<BillableGroup[] | null> {
  const { data: billed, error } = await db.from("invoice_jobs").select("action_id");
  if (error) return null;
  const done = new Set((billed as { action_id: string }[]).map((b) => b.action_id));

  const { data: rows, error: jobsError } = await db
    .from("actions")
    .select("id, name, status, action_type, priority, estimated_cost, requested_at, actual_start, actual_end, updated_at, distance_km, client_request_id, location:locations(name, city)")
    .eq("organization_id", orgId)
    .eq("status", "completed")
    .not("client_request_id", "is", null);
  if (jobsError) throw new Error(jobsError.message);
  type Row = CompletedJob & { estimated_cost: number | null; client_request_id: string };
  const jobs = (rows as Row[]).filter((j) => !done.has(j.id));
  if (jobs.length === 0) return [];

  type Request = { id: string; organization_id: string; action_type: string; priority: string };
  const [requests, extras, { data: types }] = await Promise.all([
    inBatches<Request>(jobs.map((j) => j.client_request_id), (b) => db.from("actions").select("id, organization_id, action_type, priority").in("id", b)),
    inBatches<{ action_id: string; extra_id: string; quantity: number }>(jobs.map((j) => j.id), (b) =>
      db.from("action_extras").select("action_id, extra_id, quantity").in("action_id", b),
    ),
    db.from("configurable_field_options").select("code, label").eq("organization_id", orgId).eq("field_key", "action_type"),
  ]);
  const requestById = new Map(requests.map((r) => [r.id, r]));
  const labels = new Map(((types ?? []) as { code: string; label: string }[]).map((t) => [t.code, t.label]));
  const clientIds = [...new Set(requests.map((r) => r.organization_id))].filter((id) => !only || id === only.clientId);
  if (clientIds.length === 0) return [];
  const [names, profiles, books] = await Promise.all([
    inBatches<{ id: string; name: string }>(clientIds, (b) => db.from("organizations").select("id, name").in("id", b)),
    inBatches<{ organization_id: string; sla_credit_pct: number }>(clientIds, (b) =>
      db.from("billing_profiles").select("organization_id, sla_credit_pct").in("organization_id", b),
    ),
    Promise.all(clientIds.map((id) => loadPriceBook(db, { ownerOrgId: orgId, clientOrgId: id }))),
  ]);
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  const creditOf = new Map(profiles.map((p) => [p.organization_id, Number(p.sla_credit_pct)]));
  const bookOf = new Map(clientIds.map((id, i) => [id, books[i]]));

  const groups = new Map<string, BillableGroup>();
  for (const job of jobs) {
    const request = requestById.get(job.client_request_id);
    const book = request && bookOf.get(request.organization_id);
    if (!request || !book) continue;
    const clientId = request.organization_id;
    const lines = linesForJob(
      book,
      { ...job, agreed_cents: agreedCents(job, request) },
      extras.filter((e) => e.action_id === job.id),
      (c) => labels.get(c) ?? c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " "),
      creditOf.get(clientId) ?? DEFAULT_SLA_CREDIT_PCT,
    );
    const period = lines[0].done_on.slice(0, 7);
    if (only && only.period !== period) continue;
    const key = `${clientId}|${period}`;
    const group = groups.get(key) ?? { clientId, clientName: nameOf.get(clientId) ?? "Client", period, jobs: [], netCents: 0 };
    const netCents = lines.reduce((s, l) => s + l.amount_cents, 0);
    group.jobs.push({ id: job.id, name: job.name, site: lines[0].site, doneOn: lines[0].done_on, netCents, slaMissed: lines.some((l) => l.kind === "sla_credit"), lines });
    group.netCents += netCents;
    groups.set(key, group);
  }
  for (const g of groups.values()) g.jobs.sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  return [...groups.values()].sort((a, b) => b.period.localeCompare(a.period) || a.clientName.localeCompare(b.clientName));
}

export type Party = { name: string; address: string; siret: string; vat_number: string; email: string; payment_details?: string };
export type InvoiceDoc = {
  id: string;
  organization_id: string;
  reference: string;
  status: "draft" | "sent" | "paid" | "void";
  period: string | null;
  issued_on: string;
  due_on: string | null;
  paid_on: string | null;
  net_cents: number;
  vat_rate: number;
  vat_cents: number;
  amount_cents: number;
  currency: string;
  seller: Party | null;
  buyer: Party | null;
  lines: (InvoiceLine & { id: string })[];
};

/** One invoice with its lines. RLS decides who may read it. */
export async function loadInvoiceDoc(db: Db, id: string): Promise<InvoiceDoc | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: inv } = await db.from("invoices").select("*").eq("id", id).maybeSingle();
  if (!inv?.from_jobs) return null;
  const { data: lines } = await db.from("invoice_lines").select("*").eq("invoice_id", id).order("position");
  return {
    ...inv,
    net_cents: Number(inv.net_cents),
    vat_rate: Number(inv.vat_rate),
    vat_cents: Number(inv.vat_cents),
    amount_cents: Number(inv.amount_cents),
    lines: ((lines ?? []) as (InvoiceLine & { id: string })[]).map((l) => ({
      ...l,
      quantity: Number(l.quantity),
      unit_cents: Number(l.unit_cents),
      amount_cents: Number(l.amount_cents),
    })),
  };
}
