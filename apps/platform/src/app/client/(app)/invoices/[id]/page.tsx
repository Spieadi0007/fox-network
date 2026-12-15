import Link from "next/link";
import { notFound } from "next/navigation";
import { getClientInvoiceDoc } from "@fox/supabase/actions/client-invoices";
import { InvoicePaper, PrintButton } from "@/components/invoice-paper";
import { PageHeader, buttonSecondary, linkCls } from "../../portal-ui";

export default async function ClientInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await getClientInvoiceDoc(id);
  if (!doc) notFound();

  return (
    <div className="flex flex-col gap-6">
      <Link href="/client/invoices" className={linkCls}>
        ← Invoices
      </Link>
      <PageHeader title={doc.reference} />
      <div>
        <PrintButton className={buttonSecondary} />
      </div>
      <InvoicePaper doc={doc} />
    </div>
  );
}
