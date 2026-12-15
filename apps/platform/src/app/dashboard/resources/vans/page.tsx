import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { saveWarehouse } from "@fox/supabase/actions/resources";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { Card, Field, NeedsMigration, Notice, Pill, Save, inputCls, tdCls, thCls } from "../ui";

type Wh = { id: string; name: string; kind: string; plate: string; driver_id: string | null; team_id: string | null };

export default async function VansPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [whRes, { data: stock }, { data: techs }, { data: teams }] = await Promise.all([
    db.from("warehouses").select("id, name, kind, plate, driver_id, team_id").eq("organization_id", orgId).order("kind").order("name"),
    db.from("warehouse_stock").select("warehouse_id, quantity, min_quantity").eq("organization_id", orgId),
    db.from("profiles").select("id, name, email").eq("organization_id", orgId).eq("role", "technician").order("name"),
    db.from("teams").select("id, name").eq("organization_id", orgId).order("name"),
  ]);
  if (whRes.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Vans & warehouses" />
        <NeedsMigration />
      </div>
    );
  }
  const list = (whRes.data ?? []) as Wh[];
  const people = (techs ?? []) as { id: string; name: string | null; email: string }[];
  const nameOf = new Map(people.map((p) => [p.id, p.name || p.email]));
  const teamName = new Map(((teams ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]));
  const taken = new Set(list.filter((w) => w.kind === "van" && w.driver_id).map((w) => w.driver_id));
  const totals = new Map<string, { items: number; low: number }>();
  for (const s of (stock ?? []) as { warehouse_id: string; quantity: number; min_quantity: number }[]) {
    const t = totals.get(s.warehouse_id) ?? { items: 0, low: 0 };
    t.items += Number(s.quantity);
    if (Number(s.quantity) < Number(s.min_quantity)) t.low += 1;
    totals.set(s.warehouse_id, t);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Vans & warehouses"
        count={list.length}
        description="Where spare parts are kept. A technician's van is a warehouse that travels with them."
      />
      <Notice success={success} error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          {list.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-stone-400">No vans or warehouses yet.</p>
          ) : (
            <table className="w-full min-w-[620px]">
              <thead className="border-b border-stone-100">
                <tr>
                  <th className={thCls}>Name</th>
                  <th className={thCls}>Type</th>
                  <th className={thCls}>Driver</th>
                  <th className={thCls}>Team</th>
                  <th className={`${thCls} text-right`}>Parts</th>
                  <th className={`${thCls} text-right`}>Low stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {list.map((w) => {
                  const t = totals.get(w.id) ?? { items: 0, low: 0 };
                  return (
                    <tr key={w.id} className="hover:bg-stone-50">
                      <td className={tdCls}>
                        <Link href={`/dashboard/resources/vans/${w.id}`} className="font-semibold text-stone-900 hover:underline">
                          {w.name}
                        </Link>
                        {w.plate && <span className="ml-2 text-[12px] text-stone-400">{w.plate}</span>}
                      </td>
                      <td className={tdCls}>{w.kind === "van" ? "Van" : "Warehouse"}</td>
                      <td className={tdCls}>{w.driver_id ? nameOf.get(w.driver_id) : <span className="text-stone-300">—</span>}</td>
                      <td className={tdCls}>{w.team_id ? teamName.get(w.team_id) : <span className="text-stone-300">—</span>}</td>
                      <td className={`${tdCls} text-right tabular-nums`}>{t.items}</td>
                      <td className={`${tdCls} text-right`}>{t.low ? <Pill tone="bad">{t.low}</Pill> : <span className="text-stone-300">0</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <Card title="Add a van or warehouse">
          <form action={saveWarehouse} className="flex flex-col gap-4">
            <Field label="Name">
              <input name="name" required placeholder="Van 04" className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select name="kind" defaultValue="van" className={inputCls}>
                  <option value="van">Van</option>
                  <option value="warehouse">Warehouse</option>
                </select>
              </Field>
              <Field label="Licence plate">
                <input name="plate" placeholder="AB-123-CD" className={inputCls} />
              </Field>
            </div>
            <Field label="Driver (vans)">
              <select name="driver_id" defaultValue="" className={inputCls}>
                <option value="">Nobody yet</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id} disabled={taken.has(p.id)}>
                    {p.name || p.email}
                    {taken.has(p.id) ? " (has a van)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Team">
              <select name="team_id" defaultValue="" className={inputCls}>
                <option value="">No team</option>
                {((teams ?? []) as { id: string; name: string }[]).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Save>Add</Save>
          </form>
        </Card>
      </div>
    </div>
  );
}
