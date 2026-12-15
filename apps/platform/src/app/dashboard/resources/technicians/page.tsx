import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { JOB_STAGE_LABEL, jobStage } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { NeedsMigration, Notice, Pill, certStanding, initialsOf, tdCls, thCls } from "../ui";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];

type Tech = {
  id: string;
  name: string | null;
  email: string;
  availability: string;
  team_id: string | null;
  phone: string | null;
};

export default async function TechniciansPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [techsRes, { data: teams }, { data: vans }, { data: certs }, { data: jobs }, { data: done }] = await Promise.all([
    db
      .from("profiles")
      .select("id, name, email, availability, team_id, phone")
      .eq("organization_id", orgId)
      .eq("role", "technician")
      .order("name"),
    db.from("teams").select("id, name").eq("organization_id", orgId),
    db.from("warehouses").select("id, name, plate, driver_id").eq("organization_id", orgId).eq("kind", "van"),
    db
      .from("technician_certifications")
      .select("technician_id, expires_on, certification:certifications(name)")
      .eq("organization_id", orgId),
    db
      .from("actions")
      .select("id, name, status, assigned_to, accepted_at, en_route_at, actual_start")
      .eq("organization_id", orgId)
      .in("status", OPEN)
      .not("assigned_to", "is", null),
    db.from("actions").select("assigned_to").eq("organization_id", orgId).eq("status", "completed"),
  ]);

  if (techsRes.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Technicians" />
        <NeedsMigration />
      </div>
    );
  }

  const techs = (techsRes.data ?? []) as Tech[];
  const teamName = new Map(((teams ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]));
  const vanOf = new Map(
    ((vans ?? []) as { id: string; name: string; plate: string; driver_id: string | null }[])
      .filter((v) => v.driver_id)
      .map((v) => [v.driver_id as string, v]),
  );
  const certsOf = new Map<string, { name: string; expires_on: string | null }[]>();
  for (const c of (certs ?? []) as { technician_id: string; expires_on: string | null; certification: { name: string } | null }[]) {
    certsOf.set(c.technician_id, [...(certsOf.get(c.technician_id) ?? []), { name: c.certification?.name ?? "?", expires_on: c.expires_on }]);
  }
  const jobsOf = new Map<string, Record<string, unknown>[]>();
  for (const j of (jobs ?? []) as Record<string, unknown>[]) {
    const t = j.assigned_to as string;
    jobsOf.set(t, [...(jobsOf.get(t) ?? []), j]);
  }
  const doneCount = new Map<string, number>();
  for (const d of (done ?? []) as { assigned_to: string | null }[]) {
    if (d.assigned_to) doneCount.set(d.assigned_to, (doneCount.get(d.assigned_to) ?? 0) + 1);
  }

  const today = new Date();
  const rows = techs.map((t) => {
    const mine = (jobsOf.get(t.id) ?? []).map((j) => ({ j, stage: jobStage(j) }));
    const busy = mine.find((m) => m.stage === "on_site" || m.stage === "en_route" || m.stage === "accepted");
    const status: { tone: "good" | "info" | "neutral"; label: string } =
      t.availability === "off"
        ? { tone: "neutral", label: "Off" }
        : busy
          ? { tone: "info", label: JOB_STAGE_LABEL[busy.stage] }
          : { tone: "good", label: "Available" };
    return { t, status, busy, open: mine.length, certs: certsOf.get(t.id) ?? [] };
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Technicians"
        count={techs.length}
        description="Who can take work: availability, team, van and certifications. Invite technicians from Members."
        action={
          <Link href="/dashboard/members" className="h-9 rounded-lg border border-stone-200 bg-white px-3 py-2 text-[13px] font-medium text-stone-700 hover:bg-stone-50">
            Invite in Members
          </Link>
        }
      />
      <Notice success={success} error={error} />

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-200 px-6 py-12 text-center text-sm text-stone-400">
          No technicians yet. Invite one from Members with the Technician role.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-stone-100">
              <tr>
                <th className={thCls}>Technician</th>
                <th className={thCls}>Status</th>
                <th className={thCls}>Team</th>
                <th className={thCls}>Van</th>
                <th className={thCls}>Certifications</th>
                <th className={`${thCls} text-right`}>Open</th>
                <th className={`${thCls} text-right`}>Done</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(({ t, status, busy, open, certs }) => {
                const van = vanOf.get(t.id);
                return (
                  <tr key={t.id} className="hover:bg-stone-50">
                    <td className={tdCls}>
                      <Link href={`/dashboard/resources/technicians/${t.id}`} className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-900 text-[12px] font-bold text-white">
                          {initialsOf(t.name || t.email)}
                        </span>
                        <span>
                          <span className="block font-semibold text-stone-900">{t.name || t.email}</span>
                          <span className="block text-[12px] text-stone-400">{t.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className={tdCls}>
                      <Pill tone={status.tone}>{status.label}</Pill>
                      {busy && <span className="mt-1 block max-w-[180px] truncate text-[11px] text-stone-400">{busy.j.name as string}</span>}
                    </td>
                    <td className={tdCls}>{t.team_id ? teamName.get(t.team_id) : <span className="text-stone-300">—</span>}</td>
                    <td className={tdCls}>
                      {van ? (
                        <Link href={`/dashboard/resources/vans/${van.id}`} className="hover:underline">
                          {van.name}
                          {van.plate && <span className="ml-1 text-stone-400">{van.plate}</span>}
                        </Link>
                      ) : (
                        <span className="text-stone-300">—</span>
                      )}
                    </td>
                    <td className={tdCls}>
                      <div className="flex max-w-[280px] flex-wrap gap-1">
                        {certs.length === 0 && <span className="text-stone-300">—</span>}
                        {certs.map((c) => {
                          const s = certStanding(c.expires_on, today);
                          return (
                            <Pill key={c.name} tone={s.tone === "good" ? "info" : s.tone}>
                              {c.name}
                              {s.tone === "bad" ? " · expired" : ""}
                            </Pill>
                          );
                        })}
                      </div>
                    </td>
                    <td className={`${tdCls} text-right tabular-nums`}>{open}</td>
                    <td className={`${tdCls} text-right tabular-nums`}>{doneCount.get(t.id) ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
