import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { deleteTeam, saveTeam } from "@fox/supabase/actions/resources";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Field, NeedsMigration, Notice, Save, dangerBtn, inputCls, tdCls, thCls } from "../ui";

type Team = { id: string; name: string; zone: string; lead_id: string | null };

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string; edit?: string }>;
}) {
  const { success, error, edit } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const [teamsRes, { data: techs }] = await Promise.all([
    db.from("teams").select("id, name, zone, lead_id").eq("organization_id", orgId).order("name"),
    db.from("profiles").select("id, name, email, team_id").eq("organization_id", orgId).eq("role", "technician"),
  ]);
  if (teamsRes.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Teams" />
        <NeedsMigration />
      </div>
    );
  }
  const teams = (teamsRes.data ?? []) as Team[];
  const people = (techs ?? []) as { id: string; name: string | null; email: string; team_id: string | null }[];
  const nameOf = new Map(people.map((p) => [p.id, p.name || p.email]));
  const editing = teams.find((t) => t.id === edit);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Teams" count={teams.length} description="Groups of technicians and the zone each covers." />
      <Notice success={success} error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          {teams.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-stone-400">No teams yet. Add the first one.</p>
          ) : (
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-stone-100">
                <tr>
                  <th className={thCls}>Team</th>
                  <th className={thCls}>Zone</th>
                  <th className={thCls}>Lead</th>
                  <th className={`${thCls} text-right`}>Members</th>
                  <th className={thCls} />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {teams.map((t) => (
                  <tr key={t.id}>
                    <td className={`${tdCls} font-semibold text-stone-900`}>{t.name}</td>
                    <td className={tdCls}>{t.zone || <span className="text-stone-300">—</span>}</td>
                    <td className={tdCls}>{t.lead_id ? nameOf.get(t.lead_id) : <span className="text-stone-300">—</span>}</td>
                    <td className={`${tdCls} text-right tabular-nums`}>{people.filter((p) => p.team_id === t.id).length}</td>
                    <td className={`${tdCls} whitespace-nowrap text-right`}>
                      <a href={`?edit=${t.id}`} className="mr-3 text-[12px] font-medium text-indigo-600 hover:underline">
                        Edit
                      </a>
                      <form action={deleteTeam} className="inline">
                        <input type="hidden" name="id" value={t.id} />
                        <SubmitButton className={dangerBtn}>Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <Card title={editing ? `Edit ${editing.name}` : "Add a team"}>
          <form action={saveTeam} key={editing?.id ?? "new"} className="flex flex-col gap-4">
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name">
              <input name="name" required defaultValue={editing?.name} placeholder="Paris Nord" className={inputCls} />
            </Field>
            <Field label="Zone covered">
              <input name="zone" defaultValue={editing?.zone} placeholder="Paris 8e–20e, Saint-Denis" className={inputCls} />
            </Field>
            <Field label="Team lead">
              <select name="lead_id" defaultValue={editing?.lead_id ?? ""} className={inputCls}>
                <option value="">No lead</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name || p.email}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-center gap-3">
              <Save>{editing ? "Save team" : "Add team"}</Save>
              {editing && (
                <a href="?" className="text-[13px] text-stone-500 hover:underline">
                  Cancel
                </a>
              )}
            </div>
            <p className="text-[11px] text-stone-400">Put technicians in a team from their page under Technicians.</p>
          </form>
        </Card>
      </div>
    </div>
  );
}
