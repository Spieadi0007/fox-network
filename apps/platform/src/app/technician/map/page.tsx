import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_STAGE_LABEL, jobStage, slaState, type JobStage } from "@fox/shared";
import { MapLegend, SiteMap, type MapPin } from "@/components/map";
import { STAGE_COLOR, directionsUrl } from "@/lib/maps";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];
const STAGES: JobStage[] = ["offered", "accepted", "en_route", "on_site"];

type Loc = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

export default async function TechnicianMapPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const locCols = "id, name, address, city, zip_code, latitude, longitude";
  const { data } = await db
    .from("actions")
    .select(
      `id, name, status, priority, assigned_to, accepted_at, en_route_at, actual_start, requested_at,
       location:locations(${locCols}), project:projects(location:locations(${locCols}))`,
    )
    .eq("assigned_to", user.id)
    .in("status", OPEN);

  const jobs = ((data ?? []) as Record<string, unknown>[]).map((j) => {
    const site =
      (j.location as Loc | null) ?? (j.project as { location: Loc | null } | null)?.location ?? null;
    return { ...(j as { id: string; name: string; priority: string | null }), site, stage: jobStage(j), sla: slaState(j) };
  });

  const pins: MapPin[] = jobs
    .filter((j) => j.site)
    .map((j) => ({
      id: j.id,
      locationId: j.site!.id,
      lat: j.site!.latitude,
      lng: j.site!.longitude,
      color: STAGE_COLOR[j.stage as keyof typeof STAGE_COLOR],
      size: 11,
      title: j.name,
      lines: [
        [j.site!.name, j.site!.city].filter(Boolean).join(", "),
        `${JOB_STAGE_LABEL[j.stage]}${j.sla ? ` · ${j.sla.label}` : ""}`,
      ],
      href: `/technician/${j.id}`,
      hrefLabel: "Open job",
      navigate: directionsUrl(j.site),
    }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">Map</h1>
        <p className="text-sm text-stone-500">
          {jobs.length === 0 ? "No open jobs right now." : "Your open jobs. Tap a pin to open it or get directions."}
        </p>
      </div>
      <MapLegend
        items={STAGES.map((s) => ({
          color: STAGE_COLOR[s],
          label: s === "offered" ? "New" : JOB_STAGE_LABEL[s],
          count: jobs.filter((j) => j.stage === s).length,
        }))}
      />
      <SiteMap pins={pins} className="h-[calc(100dvh-260px)] min-h-[360px]" />
    </div>
  );
}
