import Link from "next/link";
import { getBillingProfiles, saveBillingProfile, type ClientOrg } from "@fox/supabase/actions/staff-invoices";
import { Card, Field, Pill, Save, inputCls } from "../resources/ui";

/** Who bills whom, and on what terms. A sent invoice keeps a copy of these. */
export async function BillingDetails({ clients, selected }: { clients: ClientOrg[]; selected?: string }) {
  const { ownOrgId, canEdit, profiles } = await getBillingProfiles();
  if (!canEdit) return <p className="mt-5 text-sm text-stone-500">Only admins and managers can see billing details.</p>;

  const parties = [{ id: ownOrgId, name: "FoxNetwork" }, ...clients.filter((c) => c.id !== ownOrgId)];
  const current = parties.find((p) => p.id === selected) ?? parties[0];
  const own = current.id === ownOrgId;
  const byOrg = new Map(profiles.map((p) => [p.organization_id, p]));
  const p = byOrg.get(current.id);
  const ready = (id: string) => {
    const b = byOrg.get(id);
    return !!b?.legal_name && !!b.address && (id !== ownOrgId || !!b.siret);
  };

  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      <nav className="flex flex-col gap-1 self-start rounded-2xl border border-stone-200 bg-white p-1.5">
        {parties.map((party) => (
          <Link
            key={party.id}
            href={`/dashboard/invoices?tab=billing&org=${party.id}`}
            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-medium ${
              party.id === current.id ? "bg-stone-100 text-stone-900" : "text-stone-600 hover:bg-stone-50"
            }`}
          >
            <span className="truncate">{party.name}</span>
            {!ready(party.id) && <Pill tone="warn">To fill in</Pill>}
          </Link>
        ))}
      </nav>

      <Card title={own ? "FoxNetwork, as the seller" : `${current.name}, as the client`}>
        <form key={current.id} action={saveBillingProfile} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="organization_id" value={current.id} />
          <Field label="Legal name">
            <input name="legal_name" required defaultValue={p?.legal_name ?? ""} className={inputCls} />
          </Field>
          <Field label="Billing email">
            <input name="email" type="email" defaultValue={p?.email ?? ""} className={inputCls} />
          </Field>
          <Field label="Billing address" className="sm:col-span-2">
            <textarea name="address" required rows={3} defaultValue={p?.address ?? ""} className={`${inputCls} h-auto py-2`} />
          </Field>
          <Field label="SIRET">
            <input name="siret" required={own} defaultValue={p?.siret ?? ""} className={inputCls} />
          </Field>
          <Field label="VAT number">
            <input name="vat_number" defaultValue={p?.vat_number ?? ""} className={inputCls} />
          </Field>
          {own ? (
            <Field label="How to pay, printed on every invoice (bank, IBAN, legal mentions)" className="sm:col-span-2">
              <textarea name="payment_details" rows={4} defaultValue={p?.payment_details ?? ""} className={`${inputCls} h-auto py-2`} />
            </Field>
          ) : (
            <>
              <Field label="Payment terms (days)">
                <input name="payment_terms_days" inputMode="numeric" defaultValue={p?.payment_terms_days ?? 30} className={inputCls} />
              </Field>
              <Field label="VAT (%)">
                <input name="vat_rate" inputMode="decimal" defaultValue={p ? Number(p.vat_rate) : 20} className={inputCls} />
              </Field>
              <Field label="Credit when the SLA is missed (% of the intervention price)" className="sm:col-span-2">
                <input name="sla_credit_pct" inputMode="decimal" defaultValue={p ? Number(p.sla_credit_pct) : 10} className={inputCls} />
              </Field>
              <p className="text-[12px] text-stone-400 sm:col-span-2">
                VAT and the SLA credit apply to new drafts. To use them on an existing draft, delete it and create it again.
              </p>
            </>
          )}
          <div className="sm:col-span-2">
            <Save />
          </div>
        </form>
      </Card>
    </div>
  );
}
