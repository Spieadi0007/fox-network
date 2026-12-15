import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "../../portal-ui";
import { AssetForm } from "../asset-form";

export default async function NewClientAssetPage({
  searchParams,
}: {
  searchParams: Promise<{ location?: string }>;
}) {
  const { location } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db
    .from("locations")
    .select("id, name")
    .eq("organization_id", user.organizationId)
    .order("name");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Add equipment" back={{ href: "/client/assets", label: "Assets" }} />
      <AssetForm locations={data ?? []} initial={location ? { location_id: location } : undefined} />
    </div>
  );
}
