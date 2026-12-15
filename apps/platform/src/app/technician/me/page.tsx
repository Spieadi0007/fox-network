import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { setMyAvailability } from "@fox/supabase/actions/resources";
import { JOB_STAGE_LABEL, jobStage } from "@fox/shared";
import { SubmitButton } from "@/components/ui/submit-button";
import { certStanding } from "@/app/dashboard/resources/ui";
import { ShareLocation } from "./share-location";

const OPEN = ["pending", "scheduled", "in_progress", "blocked"];

const TONE = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
} as const;

export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { success, error } = await searchParams;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const meRes = await db.from("profiles").select("*").eq("id", user.id).single();
  const ready = !meRes.error;
  const me = meRes.data ?? { name: null, email: user.email, availability: "available", team_id: null, last_located_at: null };

  const [{ data: team }, { data: van }, { data: certs }, { data: jobs }] = ready
    ? await Promise.all([
        me.team_id ? db.from("teams").select("name, zone").eq("id", me.team_id).maybeSingle() : { data: null },
        db.from("warehouses").select("id, name, plate").eq("driver_id", user.id).eq("kind", "van").maybeSingle(),
        db
          .from("technician_certifications")
          .select("id, expires_on, certification:certifications(name, issuer)")
          .eq("technician_id", user.id),
        db
          .from("actions")
          .select("id, name, status, assigned_to, accepted_at, en_route_at, actual_start")
          .eq("assigned_to", user.id)
          .in("status", OPEN),
      ])
    : [{ data: null }, { data: null }, { data: [] }, { data: [] }];

  const { data: stock } = van
    ? await db
        .from("warehouse_stock")
        .select("id, quantity, min_quantity, part:parts(part_number, name, unit)")
        .eq("warehouse_id", van.id)
    : { data: [] };

  const busy = ((jobs ?? []) as Record<string, unknown>[])
    .map((j) => ({ j, stage: jobStage(j) }))
    .find((x) => x.stage === "on_site" || x.stage === "en_route" || x.stage === "accepted");
  const off = me.availability === "off";
  const today = new Date();

  type StockLine = { id: string; quantity: number; min_quantity: number; part: { part_number: string; name: string; unit: string } | null };
  const lines = ((stock ?? []) as StockLine[]).sort((a, b) => (a.part?.name ?? "").localeCompare(b.part?.name ?? ""));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">{me.name || me.email}</h1>
        <p className="text-sm text-stone-500">
          {team ? `${team.name}${team.zone ? ` · ${team.zone}` : ""}` : "No team yet"}
        </p>
      </div>

      {(success || error) && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
          {error ?? success}
        </div>
      )}

      {!ready && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Availability, van and certifications aren&apos;t switched on yet.
        </div>
      )}

      {/* Availability */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-semibold text-stone-900">Availability</div>
            <div className="text-[13px] text-stone-500">
              {busy
                ? `Busy: ${JOB_STAGE_LABEL[busy.stage].toLowerCase()} on ${busy.j.name as string}`
                : off
                  ? "Off. You won't be offered new jobs."
                  : "Available for new jobs."}
            </div>
          </div>
          <span
            className={`h-3 w-3 shrink-0 rounded-full ${busy ? "bg-indigo-500" : off ? "bg-stone-300" : "bg-emerald-500"}`}
          />
        </div>
        {ready && (
          <form action={setMyAvailability} className="mt-3 grid grid-cols-2 gap-2">
            <input type="hidden" name="back" value="/technician/me" />
            <SubmitButton
              name="availability"
              value="available"
              disabled={!off}
              className={`h-11 rounded-xl text-sm font-semibold ${!off ? "bg-emerald-600 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
            >
              Available
            </SubmitButton>
            <SubmitButton
              name="availability"
              value="off"
              disabled={off}
              className={`h-11 rounded-xl text-sm font-semibold ${off ? "bg-stone-800 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
            >
              Off
            </SubmitButton>
          </form>
        )}
      </section>

      {ready && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="mb-2 text-[13px] font-semibold text-stone-900">Location</div>
          <ShareLocation lastShared={me.last_located_at ?? null} />
        </section>
      )}

      {/* Van */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[13px] font-semibold text-stone-900">My van{van ? ` · ${van.name}` : ""}</div>
          {van?.plate && <span className="text-[12px] text-stone-400">{van.plate}</span>}
        </div>
        {!van ? (
          <p className="text-sm text-stone-400">No van assigned.</p>
        ) : lines.length === 0 ? (
          <p className="text-sm text-stone-400">Empty.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {lines.map((l) => {
              const low = Number(l.quantity) < Number(l.min_quantity);
              return (
                <li key={l.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate text-stone-800">{l.part?.name}</span>
                    <span className="block font-mono text-[11px] text-stone-400">{l.part?.part_number}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums ${low ? "bg-red-50 text-red-700" : "bg-stone-100 text-stone-700"}`}>
                    {Number(l.quantity)}
                    {l.part?.unit && l.part.unit !== "each" ? ` ${l.part.unit}` : ""}
                    {low ? " · low" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Certifications */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4">
        <div className="mb-2 text-[13px] font-semibold text-stone-900">Certifications</div>
        {((certs ?? []) as unknown[]).length === 0 ? (
          <p className="text-sm text-stone-400">None recorded. Ask your manager to add yours.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {((certs ?? []) as { id: string; expires_on: string | null; certification: { name: string; issuer: string } | null }[]).map((c) => {
              const s = certStanding(c.expires_on, today);
              return (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span>
                    <span className="block text-stone-800">{c.certification?.name}</span>
                    {c.certification?.issuer && <span className="block text-[11px] text-stone-400">{c.certification.issuer}</span>}
                  </span>
                  <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[s.tone]}`}>{s.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Link href="/technician/history" className="text-center text-[13px] font-medium text-stone-500 hover:text-stone-800">
        See my job history
      </Link>
    </div>
  );
}
