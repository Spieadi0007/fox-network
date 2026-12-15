import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createServerClient } from "@fox/supabase/client/server";
import { deleteWarehouse, removeStockLine, saveStockLine, saveWarehouse } from "@fox/supabase/actions/resources";
import { getAuthUser } from "@/lib/auth";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Field, NeedsMigration, Notice, Pill, Save, dangerBtn, inputCls, tdCls, thCls } from "../../ui";

type Line = {
  id: string;
  quantity: number;
  min_quantity: number;
  part: { id: string; part_number: string; name: string; unit: string } | null;
};

export default async function VanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { id } = await params;
  const { success, error } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;
  const here = `/dashboard/resources/vans/${id}`;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const whRes = await db.from("warehouses").select("*").eq("id", id).eq("organization_id", orgId).maybeSingle();
  if (whRes.error) return <NeedsMigration />;
  const wh = whRes.data;
  if (!wh) notFound();

  const [{ data: lines }, { data: parts }, { data: techs }, { data: teams }, { data: vans }] = await Promise.all([
    db
      .from("warehouse_stock")
      .select("id, quantity, min_quantity, part:parts(id, part_number, name, unit)")
      .eq("warehouse_id", id),
    db.from("parts").select("id, part_number, name").eq("organization_id", orgId).eq("is_active", true).order("part_number"),
    db.from("profiles").select("id, name, email").eq("organization_id", orgId).eq("role", "technician").order("name"),
    db.from("teams").select("id, name").eq("organization_id", orgId).order("name"),
    db.from("warehouses").select("id, driver_id").eq("organization_id", orgId).eq("kind", "van"),
  ]);
  const stock = ((lines ?? []) as Line[]).sort((a, b) => (a.part?.part_number ?? "").localeCompare(b.part?.part_number ?? ""));
  const catalogue = (parts ?? []) as { id: string; part_number: string; name: string }[];
  const inStock = new Set(stock.map((s) => s.part?.id));
  const addable = catalogue.filter((p) => !inStock.has(p.id));
  const taken = new Set(
    ((vans ?? []) as { id: string; driver_id: string | null }[]).filter((v) => v.id !== id && v.driver_id).map((v) => v.driver_id),
  );
  const low = stock.filter((s) => Number(s.quantity) < Number(s.min_quantity)).length;

  return (
    <div className="flex flex-col gap-6">
      <Link href="/dashboard/resources/vans" className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-stone-500 hover:text-stone-800">
        <ArrowLeft className="h-4 w-4" /> Vans & warehouses
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-bold text-stone-900">{wh.name}</h1>
        <Pill>{wh.kind === "van" ? "Van" : "Warehouse"}</Pill>
        {low > 0 && <Pill tone="bad">{low} low</Pill>}
      </div>
      <Notice success={success} error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Stock">
          {stock.length === 0 ? (
            <p className="text-sm text-stone-400">Nothing in stock yet.</p>
          ) : (
            <div className="-mx-5 -mt-5 overflow-x-auto">
              <table className="w-full min-w-[520px]">
                <thead className="border-b border-stone-100">
                  <tr>
                    <th className={thCls}>Part</th>
                    <th className={thCls}>Quantity</th>
                    <th className={thCls}>Restock below</th>
                    <th className={thCls} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {stock.map((s) => {
                    const isLow = Number(s.quantity) < Number(s.min_quantity);
                    const formId = `stock-${s.id}`;
                    return (
                      <tr key={s.id} className={isLow ? "bg-red-50/40" : ""}>
                        <td className={tdCls}>
                          <span className="block font-medium text-stone-900">{s.part?.name}</span>
                          <span className="block font-mono text-[11px] text-stone-400">{s.part?.part_number}</span>
                        </td>
                        <td className={tdCls}>
                          <input form={formId} name="quantity" type="number" min={0} step="any" defaultValue={s.quantity} className={`${inputCls} h-9 w-24`} />
                        </td>
                        <td className={tdCls}>
                          <input form={formId} name="min_quantity" type="number" min={0} step="any" defaultValue={s.min_quantity} className={`${inputCls} h-9 w-24`} />
                        </td>
                        <td className={`${tdCls} whitespace-nowrap text-right`}>
                          <form id={formId} action={saveStockLine} className="inline">
                            <input type="hidden" name="warehouse_id" value={id} />
                            <input type="hidden" name="part_id" value={s.part?.id ?? ""} />
                            <input type="hidden" name="back" value={here} />
                            <SubmitButton className="mr-3 text-[12px] font-medium text-indigo-600 hover:underline">Update</SubmitButton>
                          </form>
                          <form action={removeStockLine} className="inline">
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="back" value={here} />
                            <SubmitButton className={dangerBtn}>Remove</SubmitButton>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {addable.length > 0 ? (
            <form action={saveStockLine} className="mt-4 grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-[1fr_96px_96px_auto]">
              <input type="hidden" name="warehouse_id" value={id} />
              <input type="hidden" name="back" value={here} />
              <Field label="Add a part">
                <select name="part_id" required className={inputCls}>
                  {addable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.part_number} · {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Quantity">
                <input name="quantity" type="number" min={0} step="any" defaultValue={1} className={inputCls} />
              </Field>
              <Field label="Restock below">
                <input name="min_quantity" type="number" min={0} step="any" defaultValue={0} className={inputCls} />
              </Field>
              <div className="flex items-end">
                <Save pending="Adding…">Add</Save>
              </div>
            </form>
          ) : (
            <p className="mt-4 border-t border-stone-100 pt-4 text-[12px] text-stone-400">
              {catalogue.length === 0 ? "The spare parts catalogue is empty. " : "Every catalogue part is already here. "}
              <Link href="/dashboard/settings/parts" className="font-medium text-indigo-600 hover:underline">
                Spare parts
              </Link>
            </p>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card title="Details">
            <form action={saveWarehouse} className="flex flex-col gap-4">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="back" value={here} />
              <Field label="Name">
                <input name="name" required defaultValue={wh.name} className={inputCls} />
              </Field>
              <Field label="Type">
                <select name="kind" defaultValue={wh.kind} className={inputCls}>
                  <option value="van">Van</option>
                  <option value="warehouse">Warehouse</option>
                </select>
              </Field>
              <Field label="Licence plate">
                <input name="plate" defaultValue={wh.plate} className={inputCls} />
              </Field>
              <Field label="Driver (vans)">
                <select name="driver_id" defaultValue={wh.driver_id ?? ""} className={inputCls}>
                  <option value="">Nobody</option>
                  {((techs ?? []) as { id: string; name: string | null; email: string }[]).map((p) => (
                    <option key={p.id} value={p.id} disabled={taken.has(p.id)}>
                      {p.name || p.email}
                      {taken.has(p.id) ? " (has a van)" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Team">
                <select name="team_id" defaultValue={wh.team_id ?? ""} className={inputCls}>
                  <option value="">No team</option>
                  {((teams ?? []) as { id: string; name: string }[]).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Save />
            </form>
          </Card>
          <form action={deleteWarehouse} className="text-right">
            <input type="hidden" name="id" value={id} />
            <SubmitButton className={dangerBtn}>Delete this {wh.kind === "van" ? "van" : "warehouse"} and its stock</SubmitButton>
          </form>
        </div>
      </div>
    </div>
  );
}
