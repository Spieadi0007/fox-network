import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createServerClient } from "@fox/supabase/client/server";
import {
  addTechnicianCertification,
  removeTechnicianCertification,
  updateTechnician,
} from "@fox/supabase/actions/resources";
import { JOB_STAGE_LABEL, jobStage } from "@fox/shared";
import { getAuthUser } from "@/lib/auth";
import { setTechnicianBase } from "@fox/supabase/actions/dispatch";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Field, NeedsMigration, Notice, Pill, Save, certStanding, dangerBtn, initialsOf, inputCls } from "../../ui";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];

export default async function TechnicianPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { id } = await params;
  const { success, error } = await searchParams;
  const user = await getAuthUser();
  if (!user?.organizationId) redirect("/signin");
  const orgId = user.organizationId;
  const here = `/dashboard/resources/technicians/${id}`;

  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const techRes = await db
    .from("profiles")
    .select("*")
    .eq("id", id)
    .eq("organization_id", orgId)
    .maybeSingle();
  if (techRes.error) return <NeedsMigration />;
  const tech = techRes.data;
  if (!tech) notFound();

  const [{ data: teams }, { data: vans }, { data: held }, { data: catalogue }, { data: jobs }] = await Promise.all([
    db.from("teams").select("id, name").eq("organization_id", orgId).order("name"),
    db.from("warehouses").select("id, name, plate, driver_id").eq("organization_id", orgId).eq("kind", "van").order("name"),
    db
      .from("technician_certifications")
      .select("id, expires_on, certification:certifications(id, name, issuer)")
      .eq("technician_id", id),
    db.from("certifications").select("id, name, validity_months").eq("organization_id", orgId).order("name"),
    db
      .from("actions")
      .select("id, name, status, assigned_to, accepted_at, en_route_at, actual_start, updated_at")
      .eq("assigned_to", id)
      .order("updated_at", { ascending: false })
      .limit(12),
  ]);

  const vanList = (vans ?? []) as { id: string; name: string; plate: string; driver_id: string | null }[];
  const myVan = vanList.find((v) => v.driver_id === id);
  const heldList = (held ?? []) as { id: string; expires_on: string | null; certification: { id: string; name: string; issuer: string } | null }[];
  const heldIds = new Set(heldList.map((h) => h.certification?.id));
  const addable = ((catalogue ?? []) as { id: string; name: string; validity_months: number | null }[]).filter((c) => !heldIds.has(c.id));
  const jobList = (jobs ?? []) as Record<string, unknown>[];
  const today = new Date();

  return (
    <div className="flex flex-col gap-6">
      <Link href="/dashboard/resources/technicians" className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-stone-500 hover:text-stone-800">
        <ArrowLeft className="h-4 w-4" /> Technicians
      </Link>
      <div className="flex items-center gap-4">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-900 text-[15px] font-bold text-white">
          {initialsOf(tech.name || tech.email)}
        </span>
        <div>
          <h1 className="text-[22px] font-bold text-stone-900">{tech.name || tech.email}</h1>
          <p className="text-[13px] text-stone-500">
            {tech.email}
            {tech.role !== "technician" && <span className="ml-2 text-amber-600">Role: {tech.role}</span>}
          </p>
        </div>
      </div>
      <Notice success={success} error={error} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Details">
          <form action={updateTechnician} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="back" value={here} />
            <Field label="Availability">
              <select name="availability" defaultValue={tech.availability} className={inputCls}>
                <option value="available">Available for new jobs</option>
                <option value="off">Off</option>
              </select>
            </Field>
            <Field label="Team">
              <select name="team_id" defaultValue={tech.team_id ?? ""} className={inputCls}>
                <option value="">No team</option>
                {((teams ?? []) as { id: string; name: string }[]).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Van">
              <select name="van_id" defaultValue={myVan?.id ?? ""} className={inputCls}>
                <option value="">No van</option>
                {vanList.map((v) => (
                  <option key={v.id} value={v.id} disabled={!!v.driver_id && v.driver_id !== id}>
                    {v.name}
                    {v.plate ? ` · ${v.plate}` : ""}
                    {v.driver_id && v.driver_id !== id ? " (taken)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Phone">
              <input name="phone" defaultValue={tech.phone ?? ""} placeholder="+33 6 …" className={inputCls} />
            </Field>
            <Field label="Max travel radius (km)">
              <input name="max_radius_km" type="number" min={1} defaultValue={tech.max_radius_km ?? ""} className={inputCls} />
            </Field>
            <div className="flex items-end">
              <Save />
            </div>
          </form>
        </Card>

        <Card title="Certifications">
          {heldList.length === 0 ? (
            <p className="text-sm text-stone-400">None recorded yet.</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {heldList.map((h) => {
                const s = certStanding(h.expires_on, today);
                return (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span>
                      <span className="block text-sm font-medium text-stone-900">{h.certification?.name}</span>
                      {h.certification?.issuer && <span className="block text-[12px] text-stone-400">{h.certification.issuer}</span>}
                    </span>
                    <span className="flex items-center gap-3">
                      <Pill tone={s.tone}>{s.label}</Pill>
                      <form action={removeTechnicianCertification}>
                        <input type="hidden" name="id" value={h.id} />
                        <input type="hidden" name="back" value={here} />
                        <SubmitButton className={dangerBtn}>Remove</SubmitButton>
                      </form>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {addable.length > 0 ? (
            <form action={addTechnicianCertification} className="mt-4 grid gap-3 border-t border-stone-100 pt-4 sm:grid-cols-[1fr_160px_auto]">
              <input type="hidden" name="technician_id" value={id} />
              <input type="hidden" name="back" value={here} />
              <Field label="Add certification">
                <select name="certification_id" className={inputCls} required>
                  {addable.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.validity_months ? ` (${c.validity_months} months)` : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Expires">
                <input name="expires_on" type="date" className={inputCls} />
              </Field>
              <div className="flex items-end">
                <Save pending="Adding…">Add</Save>
              </div>
            </form>
          ) : (
            <p className="mt-4 border-t border-stone-100 pt-4 text-[12px] text-stone-400">
              {heldList.length ? "Holds every certification in the catalogue." : ""}{" "}
              <Link href="/dashboard/resources/certifications" className="font-medium text-indigo-600 hover:underline">
                Manage certifications
              </Link>
            </p>
          )}
          <p className="mt-2 text-[11px] text-stone-400">Leave the expiry blank to use the certification&apos;s usual validity from today.</p>
        </Card>
      </div>

      <Card title="Location for dispatch">
        <form action={setTechnicianBase} className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <input type="hidden" name="id" value={tech.id} />
          <Field label="Base (home or depot address)">
            <input
              name="base_address"
              defaultValue={tech.base_address ?? ""}
              placeholder="12 rue de la Paix, 75002 Paris"
              className={inputCls}
            />
          </Field>
          <div className="flex items-end">
            <Save pending="Locating…">Save base</Save>
          </div>
        </form>
        <p className="mt-2 text-[12px] text-stone-500">
          {tech.last_located_at
            ? `Last shared live position ${new Date(tech.last_located_at).toLocaleString("en-GB", { timeZone: "Europe/Paris", dateStyle: "medium", timeStyle: "short" })}. Positions older than 12 hours fall back to the base.`
            : tech.base_lat != null
              ? "Located from the base. They can also share a live position from the Me tab in the app."
              : "Not located yet: dispatch can't measure the distance to their jobs until a base is set or they share their position."}
        </p>
      </Card>

      <Card title="Recent jobs">
        {jobList.length === 0 ? (
          <p className="text-sm text-stone-400">No jobs yet.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {jobList.map((j) => {
              const open = OPEN.includes(j.status as string);
              const stage = jobStage(j);
              return (
                <li key={j.id as string} className="flex items-center justify-between py-2.5">
                  <Link href={`/dashboard/actions/${j.id}`} className="text-sm font-medium text-stone-900 hover:underline">
                    {j.name as string}
                  </Link>
                  <Pill tone={open ? "info" : j.status === "completed" ? "good" : "neutral"}>
                    {open ? JOB_STAGE_LABEL[stage] : String(j.status).replace(/_/g, " ")}
                  </Pill>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
