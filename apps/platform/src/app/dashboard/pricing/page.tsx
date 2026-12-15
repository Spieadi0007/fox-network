import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getServiceTypes } from "@fox/supabase/actions/service-types";
import { getClientOrganizations } from "@fox/supabase/actions/staff-invoices";
import {
  createClientList,
  deleteClientList,
  deleteExtra,
  ensureStandardList,
  saveExtra,
  savePriceList,
} from "@fox/supabase/actions/pricing";
import { DEFAULT_TIER_CENTS, TIERS, loadPriceBook, priceKey, type PriceBook } from "@fox/supabase/pricing";
import { SLA_HOURS, SLA_TIER_LABEL } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Field, Notice, Save, dangerBtn, inputCls, tdCls, thCls } from "../resources/ui";

const COUNTING: Record<string, string> = {
  on_site_time: "Hours on site, counted automatically",
  travel_distance: "Travel distance, counted automatically",
  manual: "Added on the job by staff",
};

const euros = (c: number | null | undefined) =>
  c == null ? "" : (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });

const tierWindow = (t: string) => {
  const h = SLA_HOURS[t];
  return h >= 48 ? `${h / 24} days` : `${h} h`;
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string; list?: string; tab?: string; edit?: string }>;
}) {
  const { success, error, list: listParam, tab, edit } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  if (user.role !== "admin" && user.role !== "manager") redirect("/dashboard");
  const orgId = user.organizationId;

  const standardId = await ensureStandardList();
  if (!standardId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Price lists" />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          Price lists need the database update <span className="font-mono">050_price_lists.sql</span>. Run it in the Supabase SQL editor.
        </div>
      </div>
    );
  }

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [{ data: lists }, { data: types }, clients] = await Promise.all([
    db.from("price_lists").select("id, kind, client_org_id, notes, updated_at").eq("organization_id", orgId),
    getServiceTypes(orgId),
    getClientOrganizations(),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const all = (lists ?? []) as { id: string; kind: string; client_org_id: string | null; notes: string; updated_at: string }[];
  const clientLists = all
    .filter((l) => l.kind === "client")
    .sort((a, b) => (clientName.get(a.client_org_id!) ?? "").localeCompare(clientName.get(b.client_org_id!) ?? ""));
  const current = all.find((l) => l.id === listParam) ?? all.find((l) => l.kind === "standard")!;
  const isClient = current.kind === "client";
  const book: PriceBook = await loadPriceBook(db, { ownerOrgId: orgId, clientOrgId: current.client_org_id });
  const mine = isClient ? book.own : book.standard;
  const activeTypes = ((types ?? []) as { code: string; label: string; is_active: boolean }[]).filter((t) => t.is_active);
  const withoutList = clients.filter((c) => !clientLists.some((l) => l.client_org_id === c.id));
  const showExtras = tab === "extras";
  const editing = book.extras.find((e) => e.id === edit);
  const here = `/dashboard/pricing?list=${current.id}`;

  const listTitle = (l: { kind: string; client_org_id: string | null }) =>
    l.kind === "standard" ? "Fox standard" : clientName.get(l.client_org_id!) ?? "Client";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Price lists"
        description="What clients pay per intervention, excl. VAT. The first hour on site is included; extras are charged on top."
      />
      <Notice success={success} error={error} />

      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200">
        {[
          { key: "prices", label: "Prices", href: here },
          { key: "extras", label: "Extras catalogue", href: "/dashboard/pricing?tab=extras" },
        ].map((t) => (
          <Link
            key={t.key}
            href={t.href}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] font-medium ${
              (t.key === "extras") === showExtras ? "border-stone-900 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {showExtras ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
            {book.extras.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-stone-400">
                No extras yet. Typical ones: <b>Extra hour on site</b> (per hour, counted from on-site time) and{" "}
                <b>Travel</b> (per km beyond what&apos;s included).
              </p>
            ) : (
              <table className="w-full min-w-[560px]">
                <thead className="border-b border-stone-100">
                  <tr>
                    <th className={thCls}>Extra</th>
                    <th className={thCls}>Unit</th>
                    <th className={thCls}>How it&apos;s counted</th>
                    <th className={thCls} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {book.extras.map((e) => (
                    <tr key={e.id}>
                      <td className={tdCls}>
                        <span className="font-semibold text-stone-900">{e.name}</span>
                        {e.description && <span className="block text-[12px] text-stone-400">{e.description}</span>}
                      </td>
                      <td className={tdCls}>{e.unit}</td>
                      <td className={tdCls}>{COUNTING[e.counting]}</td>
                      <td className={`${tdCls} whitespace-nowrap text-right`}>
                        <Link href={`/dashboard/pricing?tab=extras&edit=${e.id}`} className="mr-3 text-[12px] font-medium text-indigo-600 hover:underline">
                          Edit
                        </Link>
                        <form action={deleteExtra} className="inline">
                          <input type="hidden" name="id" value={e.id} />
                          <SubmitButton className={dangerBtn}>Remove</SubmitButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Card title={editing ? `Edit ${editing.name}` : "Add an extra"}>
            <form action={saveExtra} key={editing?.id ?? "new"} className="flex flex-col gap-4">
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <Field label="Name">
                <input name="name" required defaultValue={editing?.name} placeholder="Extra hour on site" className={inputCls} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Unit">
                  <select name="unit" defaultValue={editing?.unit ?? "hour"} className={inputCls}>
                    {["hour", "km", "stop", "15 min", "job", "unit"].map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Counted">
                  <select name="counting" defaultValue={editing?.counting ?? "manual"} className={inputCls}>
                    <option value="on_site_time">On-site time</option>
                    <option value="travel_distance">Travel distance</option>
                    <option value="manual">Added by hand</option>
                  </select>
                </Field>
              </div>
              <Field label="Description">
                <input name="description" defaultValue={editing?.description} className={inputCls} />
              </Field>
              <div className="flex items-center gap-3">
                <Save>{editing ? "Save" : "Add extra"}</Save>
                {editing && (
                  <Link href="/dashboard/pricing?tab=extras" className="text-[13px] text-stone-500 hover:underline">
                    Cancel
                  </Link>
                )}
              </div>
            </form>
            <p className="mt-3 text-[11px] text-stone-400">Set each extra&apos;s price and included quantity on the Prices tab, per list.</p>
          </Card>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-3">
            <nav className="flex flex-col rounded-2xl border border-stone-200 bg-white p-1.5">
              {[all.find((l) => l.kind === "standard")!, ...clientLists].map((l) => (
                <Link
                  key={l.id}
                  href={`/dashboard/pricing?list=${l.id}`}
                  className={`rounded-lg px-3 py-2 text-[13px] ${l.id === current.id ? "bg-stone-900 font-semibold text-white" : "text-stone-700 hover:bg-stone-50"}`}
                >
                  {listTitle(l)}
                  <span className={`block text-[11px] ${l.id === current.id ? "text-white/60" : "text-stone-400"}`}>
                    {l.kind === "standard" ? "Everyone without their own list" : "Negotiated prices"}
                  </span>
                </Link>
              ))}
            </nav>
            {withoutList.length > 0 && (
              <form action={createClientList} className="flex flex-col gap-2 rounded-2xl border border-stone-200 bg-white p-3">
                <span className="text-[12px] font-medium text-stone-500">Give a client their own prices</span>
                <select name="client_org_id" required defaultValue="" className={inputCls}>
                  <option value="" disabled>
                    Pick a client…
                  </option>
                  {withoutList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <SubmitButton className="h-9 rounded-lg border border-stone-200 text-[13px] font-medium text-stone-700 hover:bg-stone-50">
                  + New client price list
                </SubmitButton>
              </form>
            )}
          </aside>

          <form action={savePriceList} className="flex flex-col gap-6">
            <input type="hidden" name="list_id" value={current.id} />
            <input type="hidden" name="back" value={here} />
            <Card
              title={`${listTitle(current)} · price per intervention`}
              action={<span className="text-[12px] text-stone-400">€ excl. VAT · first hour on site included</span>}
            >
              <p className="-mt-1 mb-4 text-[12px] text-stone-500">
                {isClient
                  ? "Fill in only the prices you negotiated with this client. Empty cells use the Fox standard price, shown in grey."
                  : "Applies to every client without a price list of their own. Empty cells use the website price for the tier, shown in grey."}
              </p>
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[620px]">
                  <thead className="border-b border-stone-100">
                    <tr>
                      <th className={thCls}>Service type</th>
                      {TIERS.map((t) => (
                        <th key={t} className={`${thCls} text-right`}>
                          {SLA_TIER_LABEL[t]}
                          <span className="block font-normal normal-case tracking-normal">within {tierWindow(t)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {activeTypes.map((ty) => (
                      <tr key={ty.code}>
                        <td className={`${tdCls} font-medium text-stone-900`}>{ty.label}</td>
                        {TIERS.map((t) => {
                          const k = priceKey(ty.code, t);
                          const fallback = isClient ? book.standard?.prices.get(k) ?? DEFAULT_TIER_CENTS[t] : DEFAULT_TIER_CENTS[t];
                          return (
                            <td key={t} className="px-2 py-2 text-right">
                              <input
                                name={`p:${ty.code}:${t}`}
                                inputMode="decimal"
                                defaultValue={euros(mine?.prices.get(k))}
                                placeholder={euros(fallback)}
                                className={`${inputCls} h-9 w-24 text-right tabular-nums placeholder:text-stone-300`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="Extras" action={<Link href="/dashboard/pricing?tab=extras" className="text-[12px] font-medium text-indigo-600 hover:underline">Manage extras</Link>}>
              {book.extras.length === 0 ? (
                <p className="text-sm text-stone-400">
                  No extras defined.{" "}
                  <Link href="/dashboard/pricing?tab=extras" className="font-medium text-indigo-600 hover:underline">
                    Add one
                  </Link>{" "}
                  (extra hours on site, travel) to charge on top of the intervention.
                </p>
              ) : (
                <div className="-mx-5 overflow-x-auto">
                  <table className="w-full min-w-[520px]">
                    <thead className="border-b border-stone-100">
                      <tr>
                        <th className={thCls}>Extra</th>
                        <th className={`${thCls} text-right`}>Price per unit</th>
                        <th className={`${thCls} text-right`}>Included</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {book.extras.map((e) => {
                        const own = mine?.extras.get(e.id);
                        const std = isClient ? book.standard?.extras.get(e.id) : undefined;
                        return (
                          <tr key={e.id}>
                            <td className={tdCls}>
                              <span className="font-medium text-stone-900">{e.name}</span>
                              <span className="block text-[11px] text-stone-400">per {e.unit} · {COUNTING[e.counting].toLowerCase()}</span>
                            </td>
                            <td className="px-2 py-2 text-right">
                              <input
                                name={`xp:${e.id}`}
                                inputMode="decimal"
                                defaultValue={euros(own?.price_cents)}
                                placeholder={std?.price_cents != null ? euros(std.price_cents) : "not charged"}
                                className={`${inputCls} h-9 w-28 text-right tabular-nums placeholder:text-stone-300`}
                              />
                            </td>
                            <td className="px-2 py-2 text-right">
                              {e.counting === "manual" ? (
                                <span className="pr-3 text-[12px] text-stone-300">—</span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5">
                                  <input
                                    name={`xi:${e.id}`}
                                    inputMode="decimal"
                                    defaultValue={own?.included ?? ""}
                                    placeholder={std?.included != null ? String(std.included) : "0"}
                                    className={`${inputCls} h-9 w-20 text-right tabular-nums placeholder:text-stone-300`}
                                  />
                                  <span className="w-8 text-left text-[12px] text-stone-400">{e.unit}</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Notes">
              <textarea
                name="notes"
                defaultValue={current.notes}
                rows={2}
                placeholder={isClient ? "Contract reference, validity, conditions…" : "Anything staff should know about standard prices"}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm focus:border-stone-400 focus:outline-none"
              />
            </Card>

            <div className="flex items-center justify-between">
              <Save>Save prices</Save>
              {isClient && (
                <span className="text-[12px] text-stone-400">
                  Last changed {new Date(current.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </span>
              )}
            </div>
          </form>
        </div>
      )}

      {!showExtras && isClient && (
        <form action={deleteClientList} className="text-right">
          <input type="hidden" name="id" value={current.id} />
          <SubmitButton className={dangerBtn}>Delete this price list (the client goes back to standard prices)</SubmitButton>
        </form>
      )}
    </div>
  );
}
