import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { humanize } from "@/lib/format";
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
import { ASSET_STATUS_LABEL } from "./status";

type AssetRow = {
  id: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  serial_number: string;
  status: string;
  location: { name: string } | null;
};

export default async function ClientAssetsPage({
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
  const { data } = await db
    .from("assets")
    .select("id, name, manufacturer, model, serial_number, status, location:locations(name)")
    .eq("organization_id", user.organizationId)
    .order("name");
  const assets: AssetRow[] = data ?? [];

  const add = (
    <Link href="/client/assets/new" className={buttonPrimary}>
      <Plus className="h-4 w-4" />
      Add equipment
    </Link>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Assets" sub="The equipment on your sites." actions={add} />
      {success && <Notice tone="success">{success}</Notice>}

      {assets.length === 0 ? (
        <EmptyState
          title="No equipment yet"
          body="Record what's installed at each site so the technician knows what they're looking at."
          action={add}
        />
      ) : (
        <div className={tableWrapCls}>
          <table className={`${tableCls} min-w-[680px]`}>
            <thead className={theadCls}>
              <tr>
                <th className={thCls}>Equipment</th>
                <th className={thCls}>Location</th>
                <th className={thCls}>Serial</th>
                <th className={thCls}>Status</th>
              </tr>
            </thead>
            <tbody className={tbodyCls}>
              {assets.map((a) => (
                <ClickableRow key={a.id} href={`/client/assets/${a.id}`} className="text-sm">
                  <td className="px-5 py-4">
                    <Link href={`/client/assets/${a.id}`} className="rounded font-semibold text-portal-text hover:underline">
                      {a.name}
                    </Link>
                    {(a.manufacturer || a.model) && (
                      <p className="mt-0.5 text-[13px] text-portal-dim">
                        {[a.manufacturer, a.model].filter(Boolean).join(" ")}
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-4 text-portal-dim">{a.location?.name ?? "—"}</td>
                  <td className="px-5 py-4 font-mono text-[13px] text-portal-dim">{a.serial_number}</td>
                  <td className="px-5 py-4 text-portal-text">
                    {ASSET_STATUS_LABEL[a.status] ?? humanize(a.status)}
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
