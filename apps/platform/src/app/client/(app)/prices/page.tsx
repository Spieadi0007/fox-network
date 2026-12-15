import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { TIERS, basePrice, extraTerms, loadPriceBook } from "@fox/supabase/pricing";
import { SLA_HOURS, SLA_TIER_LABEL } from "@fox/shared";
import { formatMoney } from "@/lib/format";
import { PageHeader, SERVICE_OPTIONS, tableCls, tableWrapCls, thCls, theadCls } from "../portal-ui";

const COUNTED: Record<string, string> = {
  on_site_time: "on-site time beyond what's included",
  travel_distance: "travel beyond what's included",
  manual: "when needed, agreed on the job",
};

const eur = (cents: number) => formatMoney(cents, { cents: true, decimals: cents % 100 ? 2 : 0 }) ?? "—";

export default async function ClientPricesPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: me } = await db.from("profiles").select("organization_id").eq("id", user.id).single();
  const book = await loadPriceBook(db, { clientOrgId: me?.organization_id ?? null });

  const labels = new Map<string, string>(SERVICE_OPTIONS.map((o) => [o.value, o.label]));
  const codes = [...labels.keys()];
  for (const list of [book.own, book.standard]) {
    for (const k of list?.prices.keys() ?? []) {
      const code = k.split("|")[0];
      if (!labels.has(code)) {
        labels.set(code, code.charAt(0).toUpperCase() + code.slice(1).replace(/_/g, " "));
        codes.push(code);
      }
    }
  }
  const charged = book.extras
    .map((e) => ({ e, t: extraTerms(book, e.id) }))
    .filter((x) => x.t.price_cents != null && x.t.price_cents > 0);
  const window = (t: string) => {
    const h = SLA_HOURS[t];
    return h >= 48 ? `${h / 24} days` : `${h} h`;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Prices"
        sub={book.own ? "Your negotiated prices per intervention, excl. VAT." : "Fox's standard prices per intervention, excl. VAT."}
      />

      <div className="flex flex-col gap-3">
        <div className={tableWrapCls}>
          <table className={tableCls}>
            <thead className={theadCls}>
              <tr>
                <th className={thCls}>Service</th>
                {TIERS.map((t) => (
                  <th key={t} className={`${thCls} text-right`}>
                    {SLA_TIER_LABEL[t]}
                    <span className="block text-[11px] font-normal normal-case text-portal-dim">within {window(t)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-portal-border">
              {codes.map((code) => (
                <tr key={code}>
                  <td className="px-4 py-3 text-sm font-semibold text-portal-text">{labels.get(code)}</td>
                  {TIERS.map((t) => {
                    const p = basePrice(book, code, t);
                    return (
                      <td key={t} className="px-4 py-3 text-right text-sm tabular-nums text-portal-text">
                        {p.source === "client" && (
                          <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-portal-accent align-middle" title="Negotiated for you" />
                        )}
                        {eur(p.cents)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-portal-dim">
          The first hour on site is included in every price.
          {book.own && " ● marks the prices negotiated for you; the others are Fox standard prices."}
        </p>
      </div>

      {charged.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-[15px] font-bold text-portal-text">Extras</h2>
          <div className={tableWrapCls}>
            <table className={tableCls}>
              <tbody className="divide-y divide-portal-border">
                {charged.map(({ e, t }) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 text-sm font-semibold text-portal-text">
                      {e.name}
                      <span className="block text-[12px] font-normal text-portal-dim">
                        {t.included && e.counting !== "manual" ? `First ${t.included} ${e.unit} included, then ` : ""}
                        {COUNTED[e.counting]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-portal-text">
                      {eur(t.price_cents!)} / {e.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
