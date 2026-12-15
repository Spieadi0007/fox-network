import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { ClickableRow } from "../requests/clickable-row";
import {
  EmptyState,
  Notice,
  PageHeader,
  buttonPrimary,
  tableCls,
  tableWrapCls,
  tbodyCls,
  thCls,
  theadCls,
} from "../portal-ui";

const CLOSED = ["completed", "cancelled"];

type LocationRow = {
  id: string;
  name: string;
  address: string;
  city: string;
  zip_code: string;
};

export default async function ClientLocationsPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string }>;
}) {
  const { success } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const orgId = user.organizationId;

  const [{ data: locs }, { data: assets }, { data: jobs }] = await Promise.all([
    db
      .from("locations")
      .select("id, name, address, city, zip_code")
      .eq("organization_id", orgId)
      .order("name"),
    db.from("assets").select("location_id").eq("organization_id", orgId),
    db.from("actions").select("location_id, status").eq("organization_id", orgId),
  ]);

  const assetCount = new Map<string, number>();
  for (const a of (assets ?? []) as { location_id: string | null }[]) {
    if (a.location_id) assetCount.set(a.location_id, (assetCount.get(a.location_id) ?? 0) + 1);
  }
  const openCount = new Map<string, number>();
  for (const j of (jobs ?? []) as { location_id: string | null; status: string }[]) {
    if (j.location_id && !CLOSED.includes(j.status)) {
      openCount.set(j.location_id, (openCount.get(j.location_id) ?? 0) + 1);
    }
  }

  const locations: LocationRow[] = locs ?? [];
  const add = (
    <Link href="/client/locations/new" className={buttonPrimary}>
      <Plus className="h-4 w-4" />
      Add location
    </Link>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Locations" sub="Your sites, and the equipment we look after there." actions={add} />
      {success && <Notice tone="success">{success}</Notice>}

      {locations.length === 0 ? (
        <EmptyState
          title="No locations yet"
          body="Add a site once and pick it every time you book an intervention there."
          action={add}
        />
      ) : (
        <div className={tableWrapCls}>
          <table className={`${tableCls} min-w-[640px]`}>
            <thead className={theadCls}>
              <tr>
                <th className={thCls}>Location</th>
                <th className={thCls}>Address</th>
                <th className={`${thCls} text-right`}>Assets</th>
                <th className={`${thCls} text-right`}>Open requests</th>
              </tr>
            </thead>
            <tbody className={tbodyCls}>
              {locations.map((l) => (
                <ClickableRow key={l.id} href={`/client/locations/${l.id}`} className="text-sm">
                  <td className="px-5 py-4">
                    <Link
                      href={`/client/locations/${l.id}`}
                      className="rounded font-semibold text-portal-text hover:underline"
                    >
                      {l.name}
                    </Link>
                  </td>
                  <td className="px-5 py-4 text-portal-dim">
                    {l.address}, {l.zip_code} {l.city}
                  </td>
                  <td className="px-5 py-4 text-right tabular-nums text-portal-text">
                    {assetCount.get(l.id) ?? 0}
                  </td>
                  <td className="px-5 py-4 text-right tabular-nums text-portal-text">
                    {openCount.get(l.id) ?? 0}
                  </td>
                </ClickableRow>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
