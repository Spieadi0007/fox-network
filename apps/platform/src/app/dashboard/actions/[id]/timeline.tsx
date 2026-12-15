import { createServerClient } from "@fox/supabase/client/server";
import { formatDateTime, humanize } from "@/lib/format";
import { Panel } from "@/components/record";

type Event = {
  id: string;
  kind: string;
  note: string | null;
  created_at: string;
  actor: { name: string | null; email: string | null } | null;
};

function describe(e: Event, names: Map<string, string>): string {
  switch (e.kind) {
    case "created":
      return "Job created";
    case "assigned":
      return `Offered to ${(e.note && names.get(e.note)) || "a technician"}`;
    case "unassigned":
      return "Technician removed";
    case "declined":
      return "Declined by the technician";
    case "accepted":
      return "Accepted by the technician";
    case "en_route":
      return "Technician on the way";
    case "arrived":
      return "Technician on site";
    case "status":
      return `Status: ${humanize(e.note)}`;
    default:
      return humanize(e.kind);
  }
}

/**
 * Everything that happened to a job, oldest first, from action_events (047).
 * A status change made in the same moment as an accept or arrival says the
 * same thing twice, so it is left out. Renders nothing before 047 has run.
 */
export async function Timeline({ actionId }: { actionId: string }) {
  const supabase = await createServerClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data, error } = await db
    .from("action_events")
    .select("id, kind, note, created_at, actor:profiles!actor_id(name, email)")
    .eq("action_id", actionId)
    .order("created_at", { ascending: true });
  if (error || !data?.length) return null;
  const events = data as Event[];

  const assignees = [
    ...new Set(events.filter((e) => e.kind === "assigned" && e.note).map((e) => e.note as string)),
  ];
  const names = new Map<string, string>();
  if (assignees.length) {
    const { data: people } = await db.from("profiles").select("id, name, email").in("id", assignees);
    for (const p of (people ?? []) as { id: string; name: string | null; email: string }[]) {
      names.set(p.id, p.name || p.email);
    }
  }

  const shown = events.filter((e, i) => {
    if (e.kind !== "status") return true;
    const t = new Date(e.created_at).getTime();
    return !events.some(
      (o, j) => j !== i && o.kind !== "status" && Math.abs(new Date(o.created_at).getTime() - t) < 2000,
    );
  });

  return (
    <Panel title="Timeline">
      <ol className="relative space-y-3 border-l border-stone-200 pl-4">
        {shown.map((e) => (
          <li key={e.id} className="relative">
            <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-stone-300" />
            <p className="text-sm text-stone-800">{describe(e, names)}</p>
            <p className="text-xs text-stone-400">
              {formatDateTime(e.created_at)}
              {e.actor ? ` · ${e.actor.name || e.actor.email}` : ""}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
