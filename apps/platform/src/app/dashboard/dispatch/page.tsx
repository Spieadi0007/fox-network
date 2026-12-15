import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_FIELDS, jobSite, loadRoster, rank, techPosition, type Ranking } from "@fox/supabase/dispatch";
import { dispatchAll, setAutoDispatch } from "@fox/supabase/actions/dispatch";
import { SLA_TIER_LABEL, slaState, jobStage } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { SlaBadge } from "@/components/sla-badge";
import { SubmitButton } from "@/components/ui/submit-button";
import { DispatchRanking } from "@/components/dispatch-ranking";
import { Notice } from "../resources/ui";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];

type Job = {
  id: string;
  name: string;
  code: string | null;
  action_type: string;
  assigned_to: string | null;
  declined_by: string[] | null;
  location_id: string | null;
  project_id: string | null;
  priority: string;
  status: string;
  requested_at: string | null;
  created_at: string;
  accepted_at: string | null;
  en_route_at: string | null;
  actual_start: string | null;
  updated_at: string;
};

function ago(iso: string, now: Date) {
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  if (user.role !== "admin" && user.role !== "manager") redirect("/dashboard");
  const orgId = user.organizationId;
  const now = new Date();

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [{ data: org }, { data: jobs, error: jobsError }, roster] = await Promise.all([
    db.from("organizations").select("auto_dispatch").eq("id", orgId).maybeSingle(),
    db
      .from("actions")
      .select(`${JOB_FIELDS}, name, code, priority, status, requested_at, created_at, accepted_at, en_route_at, actual_start, updated_at`)
      .eq("organization_id", orgId)
      .in("status", OPEN),
    loadRoster(db, orgId, now),
  ]);
  if (jobsError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Dispatch" />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          Dispatch needs the database update <span className="font-mono">049_dispatch.sql</span>. Run it in the Supabase SQL editor.
        </div>
      </div>
    );
  }

  const all = (jobs ?? []) as Job[];
  const sla = (j: Job) => slaState({ ...j, requested_at: j.requested_at ?? j.created_at }, now);
  const due = (j: Job) => sla(j)?.deadline.getTime() ?? Infinity;
  const waiting = all.filter((j) => !j.assigned_to).sort((a, b) => due(a) - due(b));
  const offered = all.filter((j) => jobStage(j) === "offered").sort((a, b) => due(a) - due(b));
  const techName = new Map(roster.techs.map((t) => [t.id, t.name || t.email]));

  // Place a few unplaced sites per visit: the geocoder allows one a second.
  const rankings = new Map<string, Ranking>();
  let geocodes = 0;
  for (const j of [...waiting, ...offered]) {
    const site = await jobSite(db, j, geocodes < 3);
    if (site && site.latitude == null) geocodes += 1;
    rankings.set(j.id, rank(j, site, roster, now));
  }

  const unlocated = roster.techs.filter((t) => !techPosition(t, now));
  const free = roster.techs.filter((t) => t.availability !== "off" && !(roster.busy.get(t.id)?.size));
  const auto = !!org?.auto_dispatch;

  const row = (j: Job, mode: "waiting" | "offered") => {
    const r = rankings.get(j.id)!;
    const s = sla(j);
    return (
      <details key={j.id} className="group rounded-2xl border border-stone-200 bg-white open:shadow-sm">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Link href={`/dashboard/actions/${j.id}`} className="truncate text-[14px] font-semibold text-stone-900 hover:underline">
                {j.name}
              </Link>
              {j.code && <span className="font-mono text-[11px] text-stone-400">{j.code}</span>}
            </div>
            <div className="text-[12px] text-stone-500">
              {j.action_type} · {SLA_TIER_LABEL[j.priority] ?? j.priority}
              {mode === "offered" && j.assigned_to && (
                <>
                  {" "}
                  · offered to <b className="font-medium text-stone-700">{techName.get(j.assigned_to) ?? "someone"}</b>{" "}
                  {ago(j.updated_at, now)}
                </>
              )}
            </div>
          </div>
          {s && <SlaBadge state={s} />}
          <div className="w-[220px] text-right text-[12px]">
            {mode === "waiting" ? (
              r.best ? (
                <span className="text-stone-600">
                  Best: <b className="font-semibold text-stone-900">{r.best.name}</b>
                  {r.best.km != null && ` · ${r.best.km} km · ~${r.best.etaMin} min`}
                </span>
              ) : (
                <span className="font-medium text-amber-700">Nobody eligible</span>
              )
            ) : (
              <span className="text-stone-500">Waiting for them to accept</span>
            )}
          </div>
          <span className="text-[12px] font-medium text-indigo-600 group-open:hidden">Rank ▾</span>
          <span className="hidden text-[12px] font-medium text-indigo-600 group-open:inline">Hide ▴</span>
        </summary>
        <div className="border-t border-stone-100">
          <DispatchRanking ranking={r} assignedTo={j.assigned_to} back="/dashboard/dispatch" />
        </div>
      </details>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dispatch"
        description="Each job goes to the nearest available technician who holds the certifications its service type needs."
        action={
          <div className="flex items-center gap-2">
            {user.role === "admin" && (
              <form action={setAutoDispatch}>
                <input type="hidden" name="on" value={auto ? "0" : "1"} />
                <SubmitButton
                  className={`h-9 rounded-lg border px-3 text-[13px] font-medium ${auto ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-stone-200 bg-white text-stone-700"}`}
                >
                  Auto-dispatch: {auto ? "On" : "Off"}
                </SubmitButton>
              </form>
            )}
            <form action={dispatchAll}>
              <SubmitButton
                disabled={!waiting.length}
                pendingLabel="Dispatching…"
                className="h-9 rounded-lg bg-stone-900 px-3 text-[13px] font-semibold text-white hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400"
              >
                Dispatch all waiting
              </SubmitButton>
            </form>
          </div>
        }
      />
      <Notice success={success} error={error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Waiting", value: waiting.length, tone: waiting.length ? "text-red-600" : "text-stone-900" },
          { label: "Offered, not accepted", value: offered.length, tone: "text-amber-600" },
          { label: "Technicians free", value: `${free.length} / ${roster.techs.length}`, tone: "text-stone-900" },
          { label: "Without a location", value: unlocated.length, tone: unlocated.length ? "text-amber-600" : "text-stone-900" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
            <div className={`text-[22px] font-bold tabular-nums ${k.tone}`}>{k.value}</div>
            <div className="text-[12px] text-stone-500">{k.label}</div>
          </div>
        ))}
      </div>

      {unlocated.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-[13px] text-amber-800">
          {unlocated.map((t) => t.name || t.email).join(", ")} {unlocated.length === 1 ? "has" : "have"} no location, so{" "}
          {unlocated.length === 1 ? "they" : "they"} can&apos;t be matched by distance. Set a base on their page under{" "}
          <Link href="/dashboard/resources/technicians" className="font-semibold underline">
            Technicians
          </Link>
          , or have them share their position from the Me tab.
        </div>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[13px] font-semibold uppercase tracking-wider text-stone-400">Waiting for a technician</h2>
        {waiting.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-stone-200 px-4 py-6 text-center text-sm text-stone-400">
            Every open job has a technician.
          </p>
        ) : (
          waiting.map((j) => row(j, "waiting"))
        )}
      </section>

      {offered.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-wider text-stone-400">Offered, not yet accepted</h2>
          {offered.map((j) => row(j, "offered"))}
        </section>
      )}

      <p className="text-[12px] text-stone-400">
        Required certifications per service type are set under{" "}
        <Link href="/dashboard/resources/certifications" className="font-medium text-indigo-600 hover:underline">
          Certifications
        </Link>
        . A technician who declines goes back into this queue; the next dispatch skips them.
      </p>
    </div>
  );
}
