import { formatDay, formatMoney } from "@/lib/format";
import Link from "next/link";
import { Receipt } from "lucide-react";
import {
  getBillable,
  getStaffInvoices,
  getClientOrganizations,
  downloadStaffInvoice,
} from "@fox/supabase/actions/staff-invoices";
import { SubmitButton } from "@/components/ui/submit-button";
import { RaiseInvoicePanel } from "./raise-invoice-panel";
import { InvoiceActions } from "./invoice-actions";
import { PageHeader } from "@/components/page-header";
import { ToInvoice } from "./to-invoice";
import { BillingDetails } from "./billing-details";

const STATUS_STYLE: Record<string, string> = {
  draft: "border-stone-200 bg-stone-50 text-stone-600",
  sent: "border-amber-200 bg-amber-50 text-amber-700",
  overdue: "border-red-200 bg-red-50 text-red-700",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-700",
  void: "border-stone-200 bg-stone-50 text-stone-400",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting payment",
  overdue: "Overdue",
  paid: "Paid",
  void: "Cancelled",
};

function money(cents: number, currency: string) {
  return formatMoney(cents, { cents: true, currency, decimals: 2 }) ?? "—";
}

function formatDate(date: string | null) {
  return formatDay(date);
}

export default async function StaffInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string; tab?: string; org?: string }>;
}) {
  const { success, error, tab, org } = await searchParams;

  // Both of these redirect non-staff to /dashboard before returning.
  const [invoices, clients, billable] = await Promise.all([
    getStaffInvoices(),
    getClientOrganizations(),
    getBillable(),
  ]);
  const ready = (billable ?? []).reduce((n, g) => n + g.jobs.length, 0);
  const readyCents = (billable ?? []).reduce((n, g) => n + g.netCents, 0);
  const view = tab === "to-invoice" || tab === "billing" ? tab : "all";
  const tabs = [
    { key: "all", label: "Invoices", href: "/dashboard/invoices" },
    { key: "to-invoice", label: ready ? `To invoice (${ready})` : "To invoice", href: "/dashboard/invoices?tab=to-invoice" },
    { key: "billing", label: "Billing details", href: "/dashboard/invoices?tab=billing" },
  ];

  const outstanding = invoices
    .filter((i) => i.status === "sent")
    .reduce((sum, i) => sum + i.amount_cents, 0);
  const overdue = invoices
    .filter((i) => i.is_overdue)
    .reduce((sum, i) => sum + i.amount_cents, 0);
  const currency = invoices[0]?.currency ?? "EUR";

  return (
    <div className="px-[26px] pb-10 pt-[22px]">
      <PageHeader
        title="Invoices"
        count={invoices.length}
        description="Everything billed to clients, and what is still owed."
      />

      {success && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="mt-5 flex gap-5 border-b border-stone-200">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            className={`-mb-px border-b-2 pb-2.5 text-[13px] font-medium ${
              view === t.key ? "border-stone-900 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {view !== "all" && billable === null && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          Invoicing from jobs needs the database update <span className="font-mono">051_job_invoices.sql</span>. Run it in the Supabase SQL editor.
        </div>
      )}
      {view === "to-invoice" && billable && <ToInvoice groups={billable} />}
      {view === "billing" && billable && <BillingDetails clients={clients} selected={org} />}

      {view === "all" && (
        <>
      {(invoices.length > 0 || ready > 0) && (
        <div className="mt-6 flex flex-wrap gap-6">
          <div>
            <p className="text-xs text-stone-500">Ready to invoice, excl. VAT</p>
            <p className="mt-0.5 font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-stone-900">
              {money(readyCents, "EUR")}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Outstanding</p>
            <p className="mt-0.5 font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-stone-900">
              {money(outstanding, currency)}
            </p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Overdue</p>
            <p
              className={`mt-0.5 font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight ${
                overdue > 0 ? "text-red-700" : "text-stone-900"
              }`}
            >
              {money(overdue, currency)}
            </p>
          </div>
        </div>
      )}

      <RaiseInvoicePanel clients={clients} />

      {invoices.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
          <Receipt className="mx-auto h-8 w-8 text-stone-300" />
          <p className="mt-3 text-sm font-medium text-stone-700">
            No invoices raised yet
          </p>
          <p className="mt-1 text-xs text-stone-400">
            Raise one above. Clients see it as soon as you send it — drafts
            stay hidden from them.
          </p>
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-xl border border-stone-200 bg-white">
          <table className="w-full min-w-[820px] text-[13.5px]">
            <thead className="border-b border-stone-200 bg-stone-50/70">
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-stone-400">
                <th className="px-3.5 py-2.5">Client</th>
                <th className="px-3.5 py-2.5">Invoice</th>
                <th className="px-3.5 py-2.5">Issued</th>
                <th className="px-3.5 py-2.5">Due</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Amount</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-sm">
              {invoices.map((invoice) => {
                const state = invoice.is_overdue ? "overdue" : invoice.status;
                return (
                  <tr key={invoice.id}>
                    <td className="px-3.5 py-2.5 text-stone-700">
                      {invoice.organization_name ?? "—"}
                    </td>
                    <td className="px-3.5 py-2.5">
                      {invoice.from_jobs ? (
                        <Link href={`/dashboard/invoices/${invoice.id}`} className="font-medium text-stone-900 underline decoration-stone-300 underline-offset-2 hover:decoration-stone-900">
                          {invoice.reference}
                        </Link>
                      ) : (
                        <p className="font-medium text-stone-900">{invoice.reference}</p>
                      )}
                      {invoice.notes && (
                        <p className="mt-0.5 max-w-[220px] truncate text-xs text-stone-500">
                          {invoice.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-stone-600">
                      {formatDate(invoice.issued_on)}
                    </td>
                    <td className="px-3.5 py-2.5 text-xs text-stone-600">
                      {formatDate(invoice.due_on) ?? "—"}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[state]}`}
                      >
                        {STATUS_LABEL[state]}
                      </span>
                      {invoice.paid_on && (
                        <p className="mt-1 text-[11px] text-stone-400">
                          {formatDate(invoice.paid_on)}
                        </p>
                      )}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-mono ${
                        invoice.status === "void"
                          ? "text-stone-400 line-through"
                          : "text-stone-900"
                      }`}
                    >
                      {money(invoice.amount_cents, invoice.currency)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center justify-end gap-2">
                        {invoice.has_pdf && (
                          <form action={downloadStaffInvoice}>
                            <input type="hidden" name="id" value={invoice.id} />
                            <SubmitButton
                              pendingLabel="…"
                              className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 transition-colors hover:border-stone-300 hover:bg-stone-50"
                            >
                              PDF
                            </SubmitButton>
                          </form>
                        )}
                        <InvoiceActions
                          id={invoice.id}
                          status={invoice.status}
                          reference={invoice.reference}
                          fromJobs={invoice.from_jobs}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
        </>
      )}
    </div>
  );
}
