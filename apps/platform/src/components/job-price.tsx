import Link from "next/link";
import { createServerClient } from "@fox/supabase/client/server";
import { getServiceTypes } from "@fox/supabase/actions/service-types";
import { addJobExtra, removeJobExtra } from "@fox/supabase/actions/pricing";
import { agreedCents, extraTerms, loadPriceBook, quoteJob } from "@fox/supabase/pricing";
import { SLA_TIER_LABEL } from "@fox/shared";
import { SubmitButton } from "@/components/ui/submit-button";

const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

type Job = {
  id: string;
  action_type: string;
  priority: string;
  status: string;
  actual_start?: string | null;
  actual_end?: string | null;
  distance_km?: number | string | null;
  client_request_id?: string | null;
  estimated_cost?: number | string | null;
};

/** What the client pays for this job, line by line, from their price list. */
export async function JobPrice({ orgId, job }: { orgId: string; job: Job }) {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: request } = job.client_request_id
    ? await db.from("actions").select("organization_id, action_type, priority").eq("id", job.client_request_id).maybeSingle()
    : { data: null };
  const clientOrg = (request?.organization_id as string | undefined) ?? null;
  const [book, { data: types }, manualRes, { data: client }, { data: billed }] = await Promise.all([
    loadPriceBook(db, { ownerOrgId: orgId, clientOrgId: clientOrg }),
    getServiceTypes(orgId),
    db.from("action_extras").select("id, extra_id, quantity").eq("action_id", job.id).order("created_at"),
    clientOrg ? db.from("organizations").select("name").eq("id", clientOrg).maybeSingle() : { data: null },
    db.from("invoice_jobs").select("invoice_id, invoice:invoices(reference)").eq("action_id", job.id).maybeSingle(),
  ]);
  if (manualRes.error) return null; // before 050
  const manual = (manualRes.data ?? []) as { id: string; extra_id: string; quantity: number }[];
  const label = new Map(((types ?? []) as { code: string; label: string }[]).map((t) => [t.code, t.label]));
  const quote = quoteJob(book, { ...job, agreed_cents: agreedCents(job, request) }, manual, (c) => label.get(c) ?? c, (t) => SLA_TIER_LABEL[t] ?? t);
  const addable = book.extras.filter((e) => e.counting === "manual" && extraTerms(book, e.id).price_cents);
  const extraName = new Map(book.extras.map((e) => [e.id, e]));

  return (
    <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
        <span className="text-[13px] font-semibold text-stone-900">Price · {client?.name ? `${client.name}, ` : ""}{quote.listLabel.toLowerCase()}</span>
        <span className="text-[12px] text-stone-400">
          {billed && (
            <>
              On invoice{" "}
              <Link href={`/dashboard/invoices/${billed.invoice_id}`} className="font-medium text-stone-700 underline">
                {billed.invoice?.reference ?? "open"}
              </Link>
              {" · "}
            </>
          )}
          excl. VAT
        </span>
      </div>
      <dl className="divide-y divide-stone-100">
        {quote.lines.map((l, i) => (
          <div key={i} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-[13px]">
            <dt className="text-stone-700">
              {l.label}
              {l.qty !== 1 && (
                <span className="text-stone-400">
                  {" "}
                  · {l.qty} {l.unit} × {eur(l.unitCents)}
                </span>
              )}
              {l.note && <span className="ml-2 text-[11px] text-amber-700">{l.note}</span>}
            </dt>
            <dd className="tabular-nums text-stone-900">{eur(l.cents)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between px-4 py-3">
          <dt className="text-[13px] font-semibold text-stone-900">Total</dt>
          <dd className="text-[16px] font-bold tabular-nums text-stone-900">{eur(quote.totalCents)}</dd>
        </div>
      </dl>
      {(manual.length > 0 || addable.length > 0) && (
        <div className="border-t border-stone-100 px-4 py-3">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">Extras added by hand</div>
          {manual.map((m) => (
            <div key={m.id} className="flex items-center justify-between py-1 text-[13px]">
              <span>
                {extraName.get(m.extra_id)?.name ?? "Extra"} · {Number(m.quantity)} {extraName.get(m.extra_id)?.unit}
              </span>
              <form action={removeJobExtra}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="action_id" value={job.id} />
                <SubmitButton className="text-[12px] font-medium text-red-600 hover:underline">Remove</SubmitButton>
              </form>
            </div>
          ))}
          {addable.length > 0 && (
            <form action={addJobExtra} className="mt-1 flex flex-wrap items-center gap-2">
              <input type="hidden" name="action_id" value={job.id} />
              <select name="extra_id" required className="h-9 rounded-lg border border-stone-200 px-2 text-[13px]">
                {addable.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({eur(extraTerms(book, e.id).price_cents ?? 0)} / {e.unit})
                  </option>
                ))}
              </select>
              <input name="quantity" type="number" min={0} step="any" defaultValue={1} className="h-9 w-20 rounded-lg border border-stone-200 px-2 text-[13px]" />
              <SubmitButton className="h-9 rounded-lg border border-stone-200 px-3 text-[13px] font-medium text-stone-700 hover:bg-stone-50">
                Add
              </SubmitButton>
            </form>
          )}
        </div>
      )}
      {job.status !== "completed" && (
        <p className="border-t border-stone-100 px-4 py-2 text-[11px] text-stone-400">
          Extra hours on site are added once the job is completed{job.distance_km == null ? "; travel once a technician is assigned" : ""}.
        </p>
      )}
    </section>
  );
}
