import Link from "next/link";
import { notFound } from "next/navigation";
import { getStaffInvoiceDoc } from "@fox/supabase/actions/staff-invoices";
import { PageHeader } from "@/components/page-header";
import { InvoicePaper, PrintButton } from "@/components/invoice-paper";
import { Notice, Pill } from "../../resources/ui";
import { InvoiceActions } from "../invoice-actions";

const STATUS = {
  draft: { tone: "neutral", label: "Draft" },
  sent: { tone: "warn", label: "Awaiting payment" },
  paid: { tone: "good", label: "Paid" },
  void: { tone: "neutral", label: "Cancelled" },
} as const;

export default async function StaffInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const [{ id }, { success, error }] = await Promise.all([params, searchParams]);
  const doc = await getStaffInvoiceDoc(id);
  if (!doc) notFound();

  return (
    <div className="flex flex-col gap-5 px-[26px] pb-10 pt-[22px]">
      <Link href="/dashboard/invoices" className="text-[12.5px] text-stone-500 hover:text-stone-900">
        ← Invoices
      </Link>
      <PageHeader
        title={doc.reference}
        badges={<Pill tone={STATUS[doc.status].tone}>{STATUS[doc.status].label}</Pill>}
        description={
          doc.status === "draft"
            ? `${doc.client_name} can't see this yet. It gets its number and dates when you send it.`
            : doc.client_name
        }
        action={
          <>
            <PrintButton className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-[11px] font-medium text-stone-600 hover:bg-stone-50" />
            <InvoiceActions id={doc.id} status={doc.status} reference={doc.reference} fromJobs />
          </>
        }
      />
      <Notice success={success} error={error} />
      <InvoicePaper doc={doc} />
    </div>
  );
}
