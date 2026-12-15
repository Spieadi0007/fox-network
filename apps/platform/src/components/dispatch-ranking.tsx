import Link from "next/link";
import type { Ranking } from "@fox/supabase/dispatch";
import { assignTechnician, dispatchNow } from "@fox/supabase/actions/dispatch";
import { SubmitButton } from "@/components/ui/submit-button";

/**
 * The ranking for one job: eligible technicians first, nearest first, with
 * why the others are not. Staff can offer it to the top match or pick anyone.
 */
export function DispatchRanking({
  ranking,
  assignedTo,
  back,
}: {
  ranking: Ranking;
  assignedTo: string | null;
  back: string;
}) {
  const th = "px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400";
  const td = "px-4 py-2.5 text-[13px] text-stone-700";
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-4 py-3">
        <div className="text-[12px] text-stone-500">
          {ranking.required.length ? (
            <>Needs {ranking.required.map((c) => c.name).join(", ")}</>
          ) : (
            <>No certification required for this service type</>
          )}
          {!ranking.siteLocated && <span className="ml-2 text-amber-700">· Site not on the map, so distance is unknown</span>}
        </div>
        {!assignedTo && (
          <form action={dispatchNow}>
            <input type="hidden" name="action_id" value={ranking.jobId} />
            <input type="hidden" name="back" value={back} />
            <SubmitButton
              disabled={!ranking.best}
              pendingLabel="Dispatching…"
              className="h-9 rounded-lg bg-emerald-600 px-3 text-[13px] font-semibold text-white hover:bg-emerald-700 disabled:bg-stone-200 disabled:text-stone-400"
            >
              {ranking.best ? `Dispatch to ${ranking.best.name}` : "Nobody eligible"}
            </SubmitButton>
          </form>
        )}
      </div>
      {ranking.candidates.length === 0 ? (
        <p className="px-4 py-6 text-sm text-stone-400">
          No technicians yet.{" "}
          <Link href="/dashboard/members" className="font-medium text-indigo-600 hover:underline">
            Invite one
          </Link>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead>
              <tr>
                <th className={th}>Technician</th>
                <th className={th}>Distance</th>
                <th className={th}>ETA</th>
                <th className={th}>Eligible</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {ranking.candidates.map((c) => {
                const current = c.id === assignedTo;
                return (
                  <tr key={c.id} className={current ? "bg-indigo-50/50" : c.id === ranking.best?.id ? "bg-emerald-50/40" : ""}>
                    <td className={td}>
                      <Link href={`/dashboard/resources/technicians/${c.id}`} className="font-medium text-stone-900 hover:underline">
                        {c.name}
                      </Link>
                      <span className="ml-2 text-[11px] text-stone-400">
                        {c.openJobs} open{c.from === "live" ? " · live position" : c.from === "base" ? " · from base" : ""}
                      </span>
                    </td>
                    <td className={`${td} tabular-nums`}>{c.km != null ? `${c.km} km` : "—"}</td>
                    <td className={`${td} tabular-nums`}>{c.etaMin != null ? `~${c.etaMin} min` : "—"}</td>
                    <td className={td}>
                      {c.ok ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Yes</span>
                      ) : (
                        <span className="text-[12px] text-stone-500">{c.why.join(" · ")}</span>
                      )}
                    </td>
                    <td className={`${td} text-right`}>
                      {current ? (
                        <span className="text-[12px] font-medium text-indigo-700">Assigned</span>
                      ) : (
                        <form action={assignTechnician} className="inline">
                          <input type="hidden" name="action_id" value={ranking.jobId} />
                          <input type="hidden" name="technician_id" value={c.id} />
                          <input type="hidden" name="back" value={back} />
                          <SubmitButton className="text-[12px] font-medium text-indigo-600 hover:underline" pendingLabel="…">
                            {assignedTo ? "Reassign" : "Offer"}
                          </SubmitButton>
                        </form>
                      )}
                    </td>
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
