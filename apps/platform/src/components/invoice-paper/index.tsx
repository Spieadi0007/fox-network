import type { InvoiceDoc, Party } from "@fox/supabase/invoicing";
import { formatDay, formatMoney } from "@/lib/format";

export { PrintButton } from "./print-button";

// Print the paper alone: hide everything that is neither it nor around it,
// and undo the scrolling layout so a long invoice runs over several pages.
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 14mm; }
  html, body { background: #fff !important; height: auto !important; }
  body *:not(:has(.invoice-paper)):not(.invoice-paper):not(.invoice-paper *) { display: none !important; }
  body *:has(.invoice-paper) { display: block !important; height: auto !important; min-height: 0 !important; max-width: none !important; overflow: visible !important; padding: 0 !important; margin: 0 !important; }
  .invoice-paper { border: 0 !important; padding: 0 !important; max-width: none !important; }
  .invoice-paper tr { break-inside: avoid; }
}`;

function PartyBlock({ title, party }: { title: string; party: Party | null }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">{title}</p>
      <p className="mt-1 font-semibold text-stone-900">{party?.name || "—"}</p>
      {party?.address && <p className="whitespace-pre-line">{party.address}</p>}
      {party?.siret && <p>SIRET {party.siret}</p>}
      {party?.vat_number && <p>VAT {party.vat_number}</p>}
      {party?.email && <p>{party.email}</p>}
    </div>
  );
}

/** The invoice itself, the same for Fox and the client, on screen and on paper. */
export function InvoicePaper({ doc }: { doc: InvoiceDoc }) {
  const eur = (cents: number) => formatMoney(cents, { cents: true, currency: doc.currency, decimals: 2 }) ?? "—";
  const draft = doc.status === "draft";
  return (
    <article className="invoice-paper max-w-[860px] rounded-2xl border border-stone-200 bg-white p-6 text-[13px] text-stone-600 sm:p-10">
      <style>{PRINT_CSS}</style>
      <header className="flex flex-wrap items-start justify-between gap-6">
        <p className="text-xl font-bold text-stone-900">{doc.seller?.name || "FoxNetwork"}</p>
        <div className="text-right">
          <p className="text-lg font-bold tracking-wide text-stone-900">
            {draft ? "DRAFT INVOICE" : doc.status === "void" ? "INVOICE, CANCELLED" : "INVOICE"}
          </p>
          {!draft && (
            <>
              <p>
                No. <b className="text-stone-900">{doc.reference}</b>
              </p>
              <p>Issued {formatDay(doc.issued_on)}</p>
              {doc.due_on && <p>Due {formatDay(doc.due_on)}</p>}
              {doc.paid_on && <p>Paid {formatDay(doc.paid_on)}</p>}
            </>
          )}
        </div>
      </header>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <PartyBlock title="From" party={doc.seller} />
        <PartyBlock title="Billed to" party={doc.buyer} />
      </div>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr className="border-b border-stone-300 text-left text-[11px] uppercase tracking-wider text-stone-400">
              <th className="py-2 pr-3 font-semibold">Date</th>
              <th className="py-2 pr-3 font-semibold">Description</th>
              <th className="py-2 pr-3 text-right font-semibold">Qty</th>
              <th className="py-2 pr-3 text-right font-semibold">Unit price</th>
              <th className="py-2 text-right font-semibold">Excl. VAT</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l) => (
              <tr key={l.id} className={`align-top ${l.kind === "job" ? "border-t border-stone-200" : ""}`}>
                <td className="whitespace-nowrap py-2 pr-3">{l.kind === "job" && formatDay(l.done_on)}</td>
                <td className="py-2 pr-3 text-stone-900">
                  {l.description}
                  {l.kind === "job" && (
                    <p className="text-[12px] text-stone-500">{[l.job_name, l.site].filter(Boolean).join(" · ")}</p>
                  )}
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
                  {l.quantity}
                  {l.kind === "extra" && ` ${l.unit}`}
                </td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{eur(l.unit_cents)}</td>
                <td className="whitespace-nowrap py-2 text-right tabular-nums text-stone-900">{eur(l.amount_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="ml-auto mt-6 w-full max-w-[280px] border-t border-stone-300 pt-3">
        <div className="flex justify-between py-1">
          <dt>Total excl. VAT</dt>
          <dd className="tabular-nums text-stone-900">{eur(doc.net_cents)}</dd>
        </div>
        <div className="flex justify-between py-1">
          <dt>VAT {doc.vat_rate.toLocaleString("fr-FR")}%</dt>
          <dd className="tabular-nums text-stone-900">{eur(doc.vat_cents)}</dd>
        </div>
        <div className="flex justify-between py-1 text-[15px] font-bold text-stone-900">
          <dt>Total incl. VAT</dt>
          <dd className="tabular-nums">{eur(doc.amount_cents)}</dd>
        </div>
      </dl>

      {doc.seller?.payment_details && (
        <footer className="mt-8 whitespace-pre-line border-t border-stone-200 pt-4 text-[12px]">{doc.seller.payment_details}</footer>
      )}
    </article>
  );
}
