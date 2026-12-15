import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { SLA_TIER_LABEL, slaState } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { LiveMap, type LiveJob, type LiveSite } from "@/components/map";
import { SITE_COLOR, STAGE_COLOR, STAGE_RANK } from "@/lib/maps";
import { PageHeader } from "../portal-ui";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];

type Loc = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  zip_code: string | null;
  latitude: number | null;
  longitude: number | null;
};

type Req = {
  id: string;
  name: string;
  status: string;
  approval_status: string | null;
  priority: string | null;
  created_at: string;
  location_id: string | null;
};

// A client sees its request's status, not Fox's internal dispatch steps.
function stageOf(r: Req): { stage: LiveJob["stage"]; label: string } {
  if (r.approval_status === "pending") return { stage: "offered", label: "Awaiting approval" };
  if (r.status === "in_progress") return { stage: "on_site", label: "Technician on site" };
  if (r.status === "scheduled") return { stage: "accepted", label: "Scheduled" };
  return { stage: "unassigned", label: "Finding a technician" };
}

export default async function ClientMapPage() {
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/client/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [{ data: locs }, { data: reqs }] = await Promise.all([
    db
      .from("locations")
      .select("id, name, address, city, zip_code, latitude, longitude")
      .eq("organization_id", orgId),
    db
      .from("actions")
      .select("id, name, status, approval_status, priority, created_at, location_id")
      .eq("organization_id", orgId)
      .in("status", OPEN)
      .neq("approval_status", "rejected"),
  ]);

  const locById = new Map(((locs ?? []) as Loc[]).map((l) => [l.id, l]));
  const jobs: LiveJob[] = ((reqs ?? []) as Req[])
    .map((r) => {
      const site = r.location_id ? locById.get(r.location_id) : undefined;
      const { stage, label } = stageOf(r);
      const sla = slaState({ requested_at: r.created_at, priority: r.priority, status: r.status });
      return {
        id: r.id,
        title: r.name,
        stage,
        stageLabel: label,
        siteId: site?.id ?? null,
        siteName: site?.name ?? null,
        city: site?.city ?? null,
        techName: null,
        tier: SLA_TIER_LABEL[r.priority ?? ""] ?? null,
        sla: sla ? { label: sla.label, tone: sla.tone } : null,
        href: `/client/requests/${r.id}`,
      };
    })
    .sort((a, b) => STAGE_RANK[a.stage] - STAGE_RANK[b.stage]);

  const sites: LiveSite[] = ((locs ?? []) as Loc[]).map((l) => ({
    id: l.id,
    name: l.name,
    sub: [l.address, l.zip_code, l.city].filter(Boolean).join(", "),
    lat: l.latitude,
    lng: l.longitude,
    initial: (l.name.trim()[0] ?? "•").toUpperCase(),
    href: `/client/locations/${l.id}`,
    newRequestHref: "/client/requests/new",
  }));

  const withOpen = new Set(jobs.map((j) => j.siteId).filter(Boolean)).size;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Map" sub="Your sites, and where we're working for you right now." />
      <LiveMap
        sites={sites}
        jobs={jobs}
        tabs={["jobs"]}
        jobsLabel="My requests"
        addLocationHref="/client/locations/new"
        emptyJobs="No open requests."
        legend={[
          { color: STAGE_COLOR.unassigned, label: "Finding a technician" },
          { color: STAGE_COLOR.offered, label: "Awaiting approval" },
          { color: STAGE_COLOR.accepted, label: "Scheduled" },
          { color: STAGE_COLOR.on_site, label: "Technician on site" },
          { color: SITE_COLOR, label: "Site, nothing open" },
        ]}
        kpis={[
          { label: "Open requests", value: String(jobs.length) },
          { label: "Sites", value: String(sites.length) },
          { label: "Sites with work open", value: String(withOpen) },
          { label: "Technician on site", value: String(jobs.filter((j) => j.stage === "on_site").length) },
        ]}
      />
    </div>
  );
}
