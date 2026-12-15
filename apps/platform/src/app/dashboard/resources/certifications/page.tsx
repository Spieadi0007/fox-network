import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { deleteCertification, saveCertification } from "@fox/supabase/actions/resources";
import { saveRequiredCertifications } from "@fox/supabase/actions/dispatch";
import { getServiceTypes } from "@fox/supabase/actions/service-types";
import { getAuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Field, NeedsMigration, Notice, Save, dangerBtn, inputCls, tdCls, thCls } from "../ui";

type Cert = {
  id: string;
  name: string;
  issuer: string;
  validity_months: number | null;
  required_by: string;
  description: string;
};

const REQUIRED_BY: Record<string, string> = {
  law: "Law",
  manufacturer: "Manufacturer",
  client: "Client",
  internal: "Fox internal",
};

export default async function CertificationsPage({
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
  const [certsRes, { data: held }, { data: types }, { data: reqs }] = await Promise.all([
    db.from("certifications").select("*").eq("organization_id", orgId).order("name"),
    db.from("technician_certifications").select("certification_id, expires_on").eq("organization_id", orgId),
    getServiceTypes(orgId),
    db.from("service_type_certifications").select("action_type_code, certification_id").eq("organization_id", orgId),
  ]);
  if (certsRes.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Certifications" />
        <NeedsMigration />
      </div>
    );
  }
  const certs = (certsRes.data ?? []) as Cert[];
  const todayIso = new Date().toISOString().slice(0, 10);
  const holders = new Map<string, number>();
  for (const h of (held ?? []) as { certification_id: string; expires_on: string | null }[]) {
    if (!h.expires_on || h.expires_on >= todayIso) holders.set(h.certification_id, (holders.get(h.certification_id) ?? 0) + 1);
  }
  const editing = certs.find((c) => c.id === edit);
  const activeTypes = ((types ?? []) as { code: string; label: string; is_active: boolean }[]).filter((t) => t.is_active);
  const needed = new Set(
    ((reqs ?? []) as { action_type_code: string; certification_id: string }[]).map((r) => `${r.action_type_code}|${r.certification_id}`),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Certifications"
        count={certs.length}
        description="Qualifications a job can require (IRVE, electrical clearances, vendor training). Record who holds them on each technician."
      />
      <Notice success={success} error={error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          {certs.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-stone-400">
              No certifications yet. Add the ones your jobs need, for example IRVE P2 or Habilitation BR.
            </p>
          ) : (
            <table className="w-full min-w-[620px]">
              <thead className="border-b border-stone-100">
                <tr>
                  <th className={thCls}>Certification</th>
                  <th className={thCls}>Issuer</th>
                  <th className={thCls}>Validity</th>
                  <th className={thCls}>Required by</th>
                  <th className={`${thCls} text-right`}>Valid holders</th>
                  <th className={thCls} />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {certs.map((c) => (
                  <tr key={c.id}>
                    <td className={tdCls}>
                      <span className="block font-semibold text-stone-900">{c.name}</span>
                      {c.description && <span className="block max-w-[280px] truncate text-[12px] text-stone-400">{c.description}</span>}
                    </td>
                    <td className={tdCls}>{c.issuer || <span className="text-stone-300">—</span>}</td>
                    <td className={tdCls}>{c.validity_months ? `${c.validity_months} months` : "No expiry"}</td>
                    <td className={tdCls}>{REQUIRED_BY[c.required_by] ?? c.required_by}</td>
                    <td className={`${tdCls} text-right tabular-nums`}>{holders.get(c.id) ?? 0}</td>
                    <td className={`${tdCls} whitespace-nowrap text-right`}>
                      <a href={`?edit=${c.id}`} className="mr-3 text-[12px] font-medium text-indigo-600 hover:underline">
                        Edit
                      </a>
                      <form action={deleteCertification} className="inline">
                        <input type="hidden" name="id" value={c.id} />
                        <SubmitButton className={dangerBtn}>Remove</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <Card title={editing ? `Edit ${editing.name}` : "Add a certification"}>
          <form action={saveCertification} key={editing?.id ?? "new"} className="flex flex-col gap-4">
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field label="Name">
              <input name="name" required defaultValue={editing?.name} placeholder="IRVE P2" className={inputCls} />
            </Field>
            <Field label="Issuer or standard">
              <input name="issuer" defaultValue={editing?.issuer} placeholder="Qualifelec" className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Validity (months)">
                <input name="validity_months" type="number" min={1} defaultValue={editing?.validity_months ?? ""} placeholder="48" className={inputCls} />
              </Field>
              <Field label="Required by">
                <select name="required_by" defaultValue={editing?.required_by ?? "law"} className={inputCls}>
                  {Object.entries(REQUIRED_BY).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="What it covers">
              <textarea
                name="description"
                defaultValue={editing?.description}
                rows={3}
                className="w-full rounded-lg border border-stone-200 px-3 py-2 text-sm focus:border-stone-400 focus:outline-none"
              />
            </Field>
            <div className="flex items-center gap-3">
              <Save>{editing ? "Save" : "Add certification"}</Save>
              {editing && (
                <a href="?" className="text-[13px] text-stone-500 hover:underline">
                  Cancel
                </a>
              )}
            </div>
          </form>
        </Card>
      </div>

      {certs.length > 0 && (
        <Card title="Required for each service type">
          <p className="mb-4 text-[12px] text-stone-500">
            Dispatch only offers a job to technicians holding every certification ticked for its service type.
          </p>
          <form action={saveRequiredCertifications} className="flex flex-col gap-4">
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full">
                <thead className="border-b border-stone-100">
                  <tr>
                    <th className={thCls}>Service type</th>
                    {certs.map((c) => (
                      <th key={c.id} className={`${thCls} text-center`}>
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {activeTypes.map((t) => (
                    <tr key={t.code}>
                      <td className={tdCls}>{t.label}</td>
                      {certs.map((c) => (
                        <td key={c.id} className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            name="req"
                            value={`${t.code}|${c.id}`}
                            defaultChecked={needed.has(`${t.code}|${c.id}`)}
                            className="h-4 w-4 accent-stone-900"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <Save>Save requirements</Save>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
