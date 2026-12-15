import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_STAGE_LABEL, SLA_TIER_LABEL, jobStage, slaState } from "@fox/shared";
import { LiveMap, type LiveJob, type LiveSite } from "@/components/map";
import { STAGE_RANK, directionsUrl } from "@/lib/maps";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];
const LOC_COLS = "id, name, address, city, zip_code, latitude, longitude";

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
  const { data } = await db
    .from("actions")
    .select(
      `id, name, status, priority, assigned_to, accepted_at, en_route_at, actual_start, requested_at,
       location:locations(${LOC_COLS}), project:projects(location:locations(${LOC_COLS}))`,
    )
    .eq("assigned_to", user.id)
    .in("status", OPEN);

  const rows = ((data ?? []) as Record<string, unknown>[]).map((j) => {
    const site =
      (j.location as Loc | null) ?? (j.project as { location: Loc | null } | null)?.location ?? null;
    return { j: j as { id: string; name: string; priority: string | null }, site, stage: jobStage(j), sla: slaState(j) };
  });
  // Next job first: on site, then en route, then accepted, then new offers.
  const order = { on_site: 0, en_route: 1, accepted: 2, offered: 3 } as Record<string, number>;
  rows.sort((a, b) => (order[a.stage] ?? 9) - (order[b.stage] ?? 9) || STAGE_RANK[a.stage] - STAGE_RANK[b.stage]);

  const jobs: LiveJob[] = rows.map(({ j, site, stage, sla }) => ({
    id: j.id,
    title: j.name,
    stage,
    stageLabel: stage === "offered" ? "New · accept?" : JOB_STAGE_LABEL[stage],
    siteId: site?.id ?? null,
    siteName: site?.name ?? null,
    city: site?.city ?? null,
    techName: null,
    tier: SLA_TIER_LABEL[j.priority ?? ""] ?? null,
    sla: sla ? { label: sla.label, tone: sla.tone } : null,
    href: `/technician/${j.id}`,
    navigate: directionsUrl(site),
  }));

  const seen = new Map<string, Loc>();
  for (const r of rows) if (r.site) seen.set(r.site.id, r.site);
  const sites: LiveSite[] = [...seen.values()].map((l) => ({
    id: l.id,
    name: l.name,
    sub: [l.address, l.zip_code, l.city].filter(Boolean).join(", "),
    lat: l.latitude,
    lng: l.longitude,
    initial: (l.name.trim()[0] ?? "•").toUpperCase(),
    navigate: directionsUrl(l),
  }));

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">Map</h1>
        <p className="text-sm text-stone-500">
          {jobs.length === 0 ? "No open jobs right now." : "Tap a job to find it on the map."}
        </p>
      </div>
      <LiveMap sites={sites} jobs={jobs} tabs={["jobs"]} jobsLabel="My jobs" emptyJobs="No open jobs." kpis={[]} compact />
    </div>
  );
}
