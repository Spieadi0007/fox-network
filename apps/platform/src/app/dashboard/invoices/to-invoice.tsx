import Link from "next/link";
import { createJobInvoice } from "@fox/supabase/actions/staff-invoices";
import type { BillableGroup } from "@fox/supabase/invoicing";
import { formatDay, formatMoney } from "@/lib/format";
import { Pill, Save } from "../resources/ui";

const eur = (cents: number) => formatMoney(cents, { cents: true, decimals: 2 }) ?? "—";
const month = (period: string) =>
  new Date(`${period}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "Europe/Paris" });

/** Completed jobs nobody has billed yet: one card per client and month. */
export function ToInvoice({ groups }: { groups: BillableGroup[] }) {
  if (groups.length === 0) {
    return (
      <p className="mt-5 rounded-xl border border-dashed border-stone-300 px-6 py-12 text-center text-sm text-stone-500">
        Nothing to invoice. Completed jobs that came from a client&apos;s request appear here.
      </p>
    );
  }
  return (
    <div className="mt-5 flex flex-col gap-5">
      <p className="text-[12.5px] text-stone-500">
        Priced from what the client agreed to, plus extras. Untick a job to leave it for later. Prices excl. VAT.
      </p>
      {groups.map((g) => (
        <form key={`${g.clientId}|${g.period}`} action={createJobInvoice} className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <input type="hidden" name="client_id" value={g.clientId} />
          <input type="hidden" name="period" value={g.period} />
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-5 py-3">
            <h2 className="text-[13px] font-semibold text-stone-900">
              {g.clientName} <span className="font-normal text-stone-400">· {month(g.period)}</span>
            </h2>
            <div className="flex items-center gap-4">
              <span className="text-[13px] tabular-nums text-stone-500">
                {g.jobs.length} {g.jobs.length === 1 ? "job" : "jobs"} · <b className="text-stone-900">{eur(g.netCents)}</b>
              </span>
              <Save pending="Creating…">Create draft</Save>
            </div>
          </div>
          <ul className="divide-y divide-stone-100">
            {g.jobs.map((j) => (
              <li key={j.id} className="flex items-start gap-3 px-5 py-3 text-[13px]">
                <input type="checkbox" name="job" value={j.id} defaultChecked aria-label={`Invoice ${j.name}`} className="mt-0.5 h-4 w-4" />
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/actions/${j.id}`} className="font-medium text-stone-900 hover:underline">
                    {j.name}
                  </Link>{" "}
                  {j.slaMissed && <Pill tone="bad">SLA missed, credited</Pill>}
                  <p className="mt-0.5 text-[12px] text-stone-500">
                    {formatDay(j.doneOn)}
                    {j.site && ` · ${j.site}`}
                  </p>
                  {j.lines.map((l, i) => (
                    <p key={i} className="text-[12px] text-stone-500">
                      {l.description}
                      {l.quantity !== 1 && ` · ${l.quantity} ${l.unit} × ${eur(l.unit_cents)}`}: {eur(l.amount_cents)}
                    </p>
                  ))}
                </div>
                <span className="tabular-nums text-stone-900">{eur(j.netCents)}</span>
              </li>
            ))}
          </ul>
        </form>
      ))}
    </div>
  );
}
