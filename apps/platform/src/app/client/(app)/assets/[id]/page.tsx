import { notFound, redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "../../portal-ui";
import { AssetForm } from "../asset-form";

export default async function ClientAssetPage({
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
  const [{ data: asset }, { data: locations }] = await Promise.all([
    db
      .from("assets")
      .select("id, name, location_id, manufacturer, model, serial_number, status, notes")
      .eq("id", id)
      .eq("organization_id", user.organizationId)
      .maybeSingle(),
    db
      .from("locations")
      .select("id, name")
      .eq("organization_id", user.organizationId)
      .order("name"),
  ]);
  if (!asset) notFound();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={asset.name} back={{ href: "/client/assets", label: "Assets" }} />
      <AssetForm initial={asset} locations={locations ?? []} />
    </div>
  );
}
