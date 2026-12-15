import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { humanize } from "@/lib/format";
import { ASSET_STATUS_LABEL } from "../../assets/status";
import { Card, PageHeader, SectionLabel, buttonSecondary } from "../../portal-ui";
import { LocationForm } from "../location-form";

export default async function ClientLocationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const { data: location } = await db
    .from("locations")
    .select(
      "id, name, address, city, state, zip_code, country, contact_name, contact_phone, access_instructions",
    )
    .eq("id", id)
    .eq("organization_id", user.organizationId)
    .maybeSingle();
  if (!location) notFound();

  const { data: assets } = await db
    .from("assets")
    .select("id, name, model, status")
    .eq("location_id", id)
    .order("name");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={location.name} back={{ href: "/client/locations", label: "Locations" }} />

      <div className="grid items-start gap-8 xl:grid-cols-[1fr_320px]">
        <LocationForm initial={location} />

        <Card className="p-5">
          <SectionLabel>Equipment here</SectionLabel>
          {(assets ?? []).length === 0 ? (
            <p className="text-sm text-portal-dim">No equipment recorded at this site.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {(assets as { id: string; name: string; model: string | null; status: string }[]).map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/client/assets/${a.id}`}
                    className="flex items-baseline justify-between gap-3 text-sm hover:underline"
                  >
                    <span className="truncate font-semibold text-portal-text">
                      {a.name}
                      {a.model ? <span className="font-normal text-portal-dim"> · {a.model}</span> : null}
                    </span>
                    <span className="shrink-0 text-xs text-portal-dim">{ASSET_STATUS_LABEL[a.status] ?? humanize(a.status)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/client/assets/new?location=${location.id}`} className={`${buttonSecondary} mt-4`}>
            <Plus className="h-3.5 w-3.5" />
            Add equipment
          </Link>
        </Card>
      </div>
    </div>
  );
}
