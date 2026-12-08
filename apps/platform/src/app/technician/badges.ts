import { resolveFieldValue } from "@fox/shared";
import { formatDateTime, formatDay, humanize } from "@/lib/format";

// Shared by the work-order list and the visit page, so a "Critical" job is
// the same red in both places and the technician learns one set of colours.

export const PRIORITY_STYLE: Record<string, string> = {
  low: "bg-stone-100 text-stone-600",
  medium: "bg-blue-100 text-blue-700",
  high: "bg-amber-100 text-amber-700",
  critical: "bg-red-100 text-red-700",
};

export const STATUS_STYLE: Record<string, string> = {
  pending: "bg-stone-100 text-stone-600",
  scheduled: "bg-sky-100 text-sky-700",
  in_progress: "bg-violet-100 text-violet-700",
  blocked: "bg-red-100 text-red-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-stone-200 text-stone-500",
};

const FALLBACK_STYLE = "bg-stone-100 text-stone-600";

export function priorityStyle(p: unknown): string {
  return PRIORITY_STYLE[String(p)] ?? FALLBACK_STYLE;
}

export function statusStyle(s: unknown): string {
  return STATUS_STYLE[String(s)] ?? FALLBACK_STYLE;
}

/** Statuses after which the visit form must not be offered again. */
export const CLOSED_STATUSES = ["completed", "cancelled"];

/**
 * The one date a technician cares about on a job: when it is booked for,
 * or failing that, when it is due. Null when the job has neither.
 */
export function jobDate(action: Record<string, unknown>): {
  label: string;
  value: string;
  overdue: boolean;
} | null {
  const scheduled = formatDateTime(action.scheduled_start as string | null);
  if (scheduled) return { label: "Scheduled", value: scheduled, overdue: false };
  const dueRaw = action.due_date as string | null;
  const due = formatDay(dueRaw);
  if (!due) return null;
  const overdue = new Date(dueRaw!).getTime() < Date.now();
  return { label: "Due", value: due, overdue };
}

/** Card fields that hold a stored code, mapped to the action column. */
const CODE_FIELDS: Record<string, string> = {
  action_priority: "priority",
  action_status: "status",
  action_type: "action_type",
};

/**
 * resolveFieldValue formats dates with the server's locale and time zone
 * (en-US, UTC on Vercel), so route the date and code fields through the
 * shared formatter instead and leave the rest to it.
 */
export function fieldValue(
  key: string,
  ctx: Parameters<typeof resolveFieldValue>[1],
): string {
  const action = ctx.action as Record<string, unknown>;
  if (key === "action_scheduled_start")
    return formatDateTime(action.scheduled_start as string | null) ?? "—";
  if (key === "action_due_date")
    return formatDay(action.due_date as string | null) ?? "—";
  const codeColumn = CODE_FIELDS[key];
  if (codeColumn) return humanize(action[codeColumn] as string | null) || "—";
  return resolveFieldValue(key, ctx);
}
