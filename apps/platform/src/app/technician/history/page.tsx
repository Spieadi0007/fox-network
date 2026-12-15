import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { ChevronRight, History } from "lucide-react";
import { formatDate, humanize } from "@/lib/format";
import { statusStyle } from "../badges";

const CLOSED_STATUSES = ["completed", "cancelled"];

/**
 * Jobs this technician has finished or that were called off. Read-only: the
 * detail page shows the visit summary for a closed job. Prices and costs are
 * deliberately left out, as in the design's technician view.
 */
export default async function TechnicianHistory() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data } = await db
    .from("actions")
    .select(
      "id, name, action_type, status, actual_end, updated_at, location:locations(name, city), project:projects(location:locations(name, city))",
    )
    .eq("assigned_to", user.id)
    .in("status", CLOSED_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(100);

  const jobs = (data ?? []) as Record<string, unknown>[];

  return (
    <div>
      <p className="font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-stone-900">
        Job history
      </p>
      <p className="mt-0.5 text-sm text-stone-400">
        {jobs.length === 0
          ? "Nothing finished yet."
          : `${jobs.length} closed job${jobs.length === 1 ? "" : "s"}.`}
      </p>

      {jobs.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <History className="mx-auto h-8 w-8 text-stone-300" />
          <p className="mt-3 text-sm font-medium text-stone-700">No closed jobs</p>
          <p className="mt-1 text-xs text-stone-400">
            Jobs you complete will be listed here.
          </p>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
          {jobs.map((job) => {
            const loc =
              (job.location as { name?: string; city?: string } | null) ??
              (job.project as { location?: { name?: string; city?: string } } | null)
                ?.location ??
              null;
            const status = job.status as string;
            const when = formatDate(
              (job.actual_end as string | null) ?? (job.updated_at as string),
            );
            return (
              <li key={job.id as string}>
                <Link
                  href={`/technician/${job.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-stone-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-stone-900">
                      {(job.name as string) || humanize(job.action_type as string)}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-stone-500">
                      {[loc?.name, loc?.city].filter(Boolean).join(" · ") || "No site"}
                      {when ? ` · ${when}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${statusStyle(status)}`}
                  >
                    {humanize(status)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-stone-300" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
