import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_STAGE_LABEL, SLA_TIER_LABEL, jobStage, slaDeadline, slaState } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { techPosition } from "@fox/supabase/dispatch";
import { LiveMap, type LiveJob, type LiveSite, type LiveTech } from "@/components/map";
import { STAGE_RANK } from "@/lib/maps";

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

function daysAgo(n: number) {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

const addressOf = (l: Loc) => [l.address, l.zip_code, l.city].filter(Boolean).join(", ");

export default async function LiveMapPage() {
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const since = daysAgo(30);
  const jobCols = `id, name, status, priority, assigned_to, accepted_at, en_route_at, actual_start, requested_at,
    location:locations(${LOC_COLS}), project:projects(location:locations(${LOC_COLS}))`;
  const [{ data: jobsRaw }, { data: locsRaw }, { data: people }, { data: doneRaw }] = await Promise.all([
    db.from("actions").select(jobCols).eq("organization_id", orgId).in("status", OPEN),
    db.from("locations").select(LOC_COLS).eq("organization_id", orgId),
    db.from("profiles").select("*").eq("organization_id", orgId),
    db
      .from("actions")
      .select("priority, requested_at, actual_start")
      .eq("organization_id", orgId)
      .eq("status", "completed")
      .not("actual_start", "is", null)
      .gte("actual_start", since),
  ]);

  const members = (people ?? []) as { id: string; name: string | null; email: string; role: string }[];
  const nameOf = new Map(members.map((p) => [p.id, p.name || p.email]));

  const now = new Date();
  const jobs = ((jobsRaw ?? []) as Job[]).map((j) => {
    const site = j.location ?? j.project?.location ?? null;
    const stage = jobStage(j);
    const sla = slaState(j, now);
    return { raw: j, site, stage, sla };
  });
  jobs.sort(
    (a, b) =>
      STAGE_RANK[a.stage] - STAGE_RANK[b.stage] ||
      (a.sla?.deadline.getTime() ?? Infinity) - (b.sla?.deadline.getTime() ?? Infinity),
  );

  const liveJobs: LiveJob[] = jobs.map(({ raw: j, site, stage, sla }) => ({
    id: j.id,
    title: j.name,
    stage,
    stageLabel: stage === "unassigned" ? "Needs technician" : JOB_STAGE_LABEL[stage],
    siteId: site?.id ?? null,
    siteName: site?.name ?? null,
    city: site?.city ?? null,
    techName: j.assigned_to ? (nameOf.get(j.assigned_to) ?? "Technician") : null,
    tier: SLA_TIER_LABEL[j.priority ?? ""] ?? null,
    sla: sla ? { label: sla.label, tone: sla.tone } : null,
    href: `/dashboard/actions/${j.id}`,
  }));

  // Every site of the organisation, plus any job site not among them.
  const siteMap = new Map<string, Loc>();
  for (const l of (locsRaw ?? []) as Loc[]) siteMap.set(l.id, l);
  for (const j of jobs) if (j.site && !siteMap.has(j.site.id)) siteMap.set(j.site.id, j.site);
  const sites: LiveSite[] = [...siteMap.values()].map((l) => ({
    id: l.id,
    name: l.name,
    sub: addressOf(l),
    lat: l.latitude,
    lng: l.longitude,
    initial: (l.name.trim()[0] ?? "•").toUpperCase(),
    href: `/dashboard/locations/${l.id}`,
  }));

  const techs: LiveTech[] = members
    .filter((m) => m.role === "technician")
    .map((m) => {
      const mine = jobs.filter((j) => j.raw.assigned_to === m.id && j.stage !== "offered");
      // What they're on now: on site beats en route beats accepted.
      const cur = mine.sort((a, b) => STAGE_RANK[b.stage] - STAGE_RANK[a.stage])[0];
      const pos = techPosition(m as never);
      return {
        id: m.id,
        name: m.name || m.email,
        lat: pos?.lat ?? null,
        lng: pos?.lng ?? null,
        live: pos?.from === "live",
        job: cur
          ? {
              title: cur.raw.name,
              stageLabel: JOB_STAGE_LABEL[cur.stage],
              siteId: cur.site?.id ?? null,
              siteName: cur.site?.name ?? null,
              moving: cur.stage === "en_route" || cur.stage === "accepted",
            }
          : null,
      };
    })
    .sort((a, b) => Number(!!a.job) - Number(!!b.job) || a.name.localeCompare(b.name));

  const done = (doneRaw ?? []) as { priority: string | null; requested_at: string | null; actual_start: string }[];
  const met = done.filter((d) => {
    const dl = slaDeadline(d.requested_at, d.priority);
    return dl && new Date(d.actual_start) <= dl;
  }).length;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-stone-900">Live map</h1>
        <p className="text-sm text-stone-500">Open jobs where they are, and who&apos;s on them.</p>
      </div>
      <LiveMap
        sites={sites}
        jobs={liveJobs}
        techs={techs}
        tabs={["jobs", "techs", "queue"]}
        addLocationHref="/dashboard/locations/new"
        kpis={[
          { label: "Open jobs", value: String(liveJobs.length) },
          {
            label: "Techs available",
            value: String(techs.filter((t) => !t.job).length),
            sub: `/ ${techs.length}`,
          },
          { label: "En route", value: String(jobs.filter((j) => j.stage === "en_route").length) },
          { label: "SLA met, 30 days", value: done.length ? `${Math.round((met / done.length) * 100)}%` : "—" },
        ]}
      />
    </div>
  );
}
