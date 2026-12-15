import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { getAuthUser } from "@/lib/auth";
import { MapLegend, SiteMap, type MapPin } from "@/components/map";
import { STAGE_COLOR } from "@/lib/maps";
import { EmptyState, PageHeader, buttonPrimary } from "../portal-ui";

const CLOSED = ["completed", "cancelled"];

type Loc = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

export default async function ClientMapPage() {
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [{ data: locs }, { data: jobs }] = await Promise.all([
    db
      .from("locations")
      .select("id, name, address, city, zip_code, latitude, longitude")
      .eq("organization_id", orgId),
    db.from("actions").select("location_id, status").eq("organization_id", orgId),
  ]);

  const open = new Map<string, number>();
  for (const j of (jobs ?? []) as { location_id: string | null; status: string }[]) {
    if (j.location_id && !CLOSED.includes(j.status)) {
      open.set(j.location_id, (open.get(j.location_id) ?? 0) + 1);
    }
  }

  const sites = (locs ?? []) as Loc[];
  const pins: MapPin[] = sites.map((l) => {
    const n = open.get(l.id) ?? 0;
    return {
      id: l.id,
      locationId: l.id,
      lat: l.latitude,
      lng: l.longitude,
      color: n > 0 ? STAGE_COLOR.open : STAGE_COLOR.site,
      size: n > 0 ? 10 : 7,
      title: l.name,
      lines: [
        [l.address, l.zip_code, l.city].filter(Boolean).join(", "),
        n > 0 ? `${n} open request${n === 1 ? "" : "s"}` : "No open request",
      ],
      href: `/client/locations/${l.id}`,
      hrefLabel: "View site",
    };
  });
  const withOpen = sites.filter((l) => open.has(l.id)).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Map" sub="Your sites, and where we're working right now." />
      {sites.length === 0 ? (
        <EmptyState
          title="No sites yet"
          body="Add a location and it shows up here."
          action={
            <Link href="/client/locations/new" className={buttonPrimary}>
              Add location
            </Link>
          }
        />
      ) : (
        <>
          <MapLegend
            items={[
              { color: STAGE_COLOR.open, label: "Open request", count: withOpen },
              { color: STAGE_COLOR.site, label: "No open request", count: sites.length - withOpen },
            ]}
          />
          <SiteMap pins={pins} className="h-[600px]" />
        </>
      )}
    </div>
  );
}
