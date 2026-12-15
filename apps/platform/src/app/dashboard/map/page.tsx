import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_STAGE_LABEL, SLA_TIER_LABEL, jobStage, slaState, type JobStage } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { SlaBadge } from "@/components/sla-badge";
import { MapLegend, SiteMap, type MapPin } from "@/components/map";
import { STAGE_COLOR } from "@/lib/maps";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];
const STAGES: JobStage[] = ["unassigned", "offered", "accepted", "en_route", "on_site"];

type Loc = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

type Job = {
  id: string;
  name: string;
  status: string;
  priority: string | null;
  assigned_to: string | null;
  accepted_at: string | null;
  en_route_at: string | null;
  actual_start: string | null;
  requested_at: string | null;
  location: Loc | null;
  project: { location: Loc | null } | null;
};

export default async function LiveMapPage() {
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const locCols = "id, name, address, city, zip_code, latitude, longitude";
  const [{ data: jobsRaw }, { data: locsRaw }, { data: people }] = await Promise.all([
    db
      .from("actions")
      .select(
        `id, name, status, priority, assigned_to, accepted_at, en_route_at, actual_start, requested_at,
         location:locations(${locCols}), project:projects(location:locations(${locCols}))`,
      )
      .eq("organization_id", orgId)
      .in("status", OPEN),
    db.from("locations").select(locCols).eq("organization_id", orgId),
    db.from("profiles").select("id, name, email").eq("organization_id", orgId),
  ]);

  const nameOf = new Map<string, string>(
    ((people ?? []) as { id: string; name: string | null; email: string }[]).map((p) => [
      p.id,
      p.name || p.email,
    ]),
  );

  const now = new Date();
  const jobs = ((jobsRaw ?? []) as Job[])
    .map((j) => {
      const site = j.location ?? j.project?.location ?? null;
      return { ...j, site, stage: jobStage(j), sla: slaState(j, now) };
    })
    .sort((a, b) => {
      const s = STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage);
      if (s !== 0) return s;
      return (a.sla?.deadline.getTime() ?? Infinity) - (b.sla?.deadline.getTime() ?? Infinity);
    });

  const jobSites = new Set(jobs.map((j) => j.site?.id).filter(Boolean));
  const pins: MapPin[] = [
    // Sites with no open job, as small grey dots for context.
    ...((locsRaw ?? []) as Loc[])
      .filter((l) => !jobSites.has(l.id))
      .map((l) => ({
        id: `site-${l.id}`,
        locationId: l.id,
        lat: l.latitude,
        lng: l.longitude,
        color: STAGE_COLOR.site,
        size: 5,
        title: l.name,
        lines: [[l.address, l.city].filter(Boolean).join(", ")],
        href: `/dashboard/locations/${l.id}`,
        hrefLabel: "View site",
      })),
    ...jobs
      .filter((j) => j.site)
      .map((j) => ({
        id: j.id,
        locationId: j.site!.id,
        lat: j.site!.latitude,
        lng: j.site!.longitude,
        color: STAGE_COLOR[j.stage as keyof typeof STAGE_COLOR],
        size: 10,
        title: j.name,
        lines: [
          `${JOB_STAGE_LABEL[j.stage]}${j.assigned_to ? ` · ${nameOf.get(j.assigned_to) ?? "Technician"}` : ""}`,
          `${j.site!.name}${j.site!.city ? `, ${j.site!.city}` : ""}`,
          ...(j.sla ? [`SLA ${SLA_TIER_LABEL[j.priority ?? ""] ?? ""}: ${j.sla.label}`] : []),
        ],
        href: `/dashboard/actions/${j.id}`,
        hrefLabel: "Open job",
      })),
  ];

  const count = (s: JobStage) => jobs.filter((j) => j.stage === s).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Live map"
        count={jobs.length}
        description="Open jobs by where they stand, and every site you look after."
      />

      <MapLegend
        items={[
          ...STAGES.map((s) => ({ color: STAGE_COLOR[s], label: JOB_STAGE_LABEL[s], count: count(s) })),
          { color: STAGE_COLOR.site, label: "Site, no open job" },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <SiteMap pins={pins} className="h-[620px]" />

        <aside className="flex max-h-[620px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3 text-[13px] font-semibold text-stone-900">
            Open jobs
          </div>
          {jobs.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-stone-400">No open jobs.</p>
          ) : (
            <ul className="flex-1 divide-y divide-stone-100 overflow-y-auto">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/dashboard/actions/${j.id}`} className="flex gap-3 px-4 py-3 hover:bg-stone-50">
                    <span
                      className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: STAGE_COLOR[j.stage as keyof typeof STAGE_COLOR] }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-stone-900">{j.name}</span>
                      <span className="block truncate text-[12px] text-stone-500">
                        {JOB_STAGE_LABEL[j.stage]}
                        {j.assigned_to ? ` · ${nameOf.get(j.assigned_to) ?? "Technician"}` : ""}
                        {j.site?.city ? ` · ${j.site.city}` : ""}
                      </span>
                      {!j.site && <span className="block text-[11px] text-amber-600">No site set</span>}
                    </span>
                    {j.sla && (
                      <span className="shrink-0">
                        <SlaBadge state={j.sla} />
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
