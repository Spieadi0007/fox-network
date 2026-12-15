/**
 * The SLA clock. A job's tier is stored as its priority; the window runs from
 * `requested_at` (when the client asked). The windows match the tiers sold on
 * the website and in the client request form:
 *   low → Relaxed, 5 days · medium → Standard, 72 h
 *   high → Urgent, 24 h  · critical → Emergency, 4 h
 * "5 business days" is counted as 5 calendar days for now.
 */

export const SLA_HOURS: Record<string, number> = {
  low: 120,
  medium: 72,
  high: 24,
  critical: 4,
};

export const SLA_TIER_LABEL: Record<string, string> = {
  low: "Relaxed",
  medium: "Standard",
  high: "Urgent",
  critical: "Emergency",
};

export function slaDeadline(
  requestedAt: string | null | undefined,
  priority: string | null | undefined,
): Date | null {
  if (!requestedAt || !priority) return null;
  const hours = SLA_HOURS[priority];
  const start = new Date(requestedAt);
  if (hours == null || Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + hours * 3_600_000);
}

export type SlaState = {
  tone: "good" | "warn" | "bad" | "neutral";
  /** Short text for a badge: "Met", "Missed", "6 h left", "Overdue 2 h". */
  label: string;
  deadline: Date;
};

function span(ms: number): string {
  const min = Math.round(Math.abs(ms) / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}

/**
 * Where a job stands against its SLA. The SLA is met when the technician is
 * on site (`arrivedAt`) before the deadline. A cancelled job has no SLA.
 */
export function slaState(job: {
  requested_at?: string | null;
  priority?: string | null;
  actual_start?: string | null;
  status?: string | null;
}, now: Date = new Date()): SlaState | null {
  if (job.status === "cancelled") return null;
  const deadline = slaDeadline(job.requested_at, job.priority);
  if (!deadline) return null;

  if (job.actual_start) {
    const met = new Date(job.actual_start).getTime() <= deadline.getTime();
    return { tone: met ? "good" : "bad", label: met ? "SLA met" : "SLA missed", deadline };
  }
  const left = deadline.getTime() - now.getTime();
  if (left < 0) return { tone: "bad", label: `Overdue ${span(left)}`, deadline };
  const window = (SLA_HOURS[job.priority ?? ""] ?? 1) * 3_600_000;
  return {
    tone: left < window * 0.25 ? "warn" : "neutral",
    label: `${span(left)} left`,
    deadline,
  };
}

/** The technician-side stage of a job, derived from its timestamps. */
export type JobStage = "offered" | "accepted" | "en_route" | "on_site" | "closed" | "unassigned";

export function jobStage(job: {
  status?: string | null;
  assigned_to?: string | null;
  accepted_at?: string | null;
  en_route_at?: string | null;
  actual_start?: string | null;
}): JobStage {
  if (job.status === "completed" || job.status === "cancelled") return "closed";
  if (!job.assigned_to) return "unassigned";
  if (job.actual_start || job.status === "in_progress") return "on_site";
  if (job.en_route_at) return "en_route";
  if (job.accepted_at) return "accepted";
  return "offered";
}

export const JOB_STAGE_LABEL: Record<JobStage, string> = {
  unassigned: "Unassigned",
  offered: "Offered",
  accepted: "Accepted",
  en_route: "En route",
  on_site: "On site",
  closed: "Closed",
};
