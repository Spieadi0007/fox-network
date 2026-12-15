"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerClient } from "../client/server";

const CUSTOM_FIELD_MODULES = [
  "travel_time",
  "work_duration",
  "parts_used",
  "checklist",
  "customer_signature",
];

/** Every field the flat visit form posts, so a failed submit can hand them back. */
const FORM_FIELDS = [
  "start_time",
  "end_time",
  "notes",
  "outcome",
  "failure_reason",
  "technician_signature",
  "photos",
  ...CUSTOM_FIELD_MODULES,
];

/**
 * What the visit form gets back when a submit fails. The values come back
 * with the error so the technician does not retype a whole visit because
 * one insert failed. On success the action redirects and never returns.
 */
export type FieldEntryState = {
  error: string | null;
  values: Record<string, string>;
};

function val(formData: FormData, key: string): string {
  return ((formData.get(key) as string) ?? "").trim();
}

const TIME_ZONE = "Europe/Paris";

/**
 * <input type="datetime-local"> posts "2026-12-09T10:00" with no offset, and
 * the server runs in UTC, so `new Date()` stored visits one or two hours off.
 * Read the value as Paris time instead.
 *
 * Same logic as parisLocalToISO in apps/platform/src/lib/format.ts; this
 * package cannot import from the app, so it carries its own copy.
 */
function parisLocalToISO(v: string): string | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  // Guess UTC, see what Paris reads at that instant, correct by the difference.
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (at: number) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(at));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - at;
  };
  // Twice: on the nights the clocks change, the first answer can land on the
  // other side of the change, where the offset differs.
  return new Date(guess - offset(guess - offset(guess))).toISOString();
}

export async function submitFieldEntry(
  _prev: FieldEntryState,
  formData: FormData,
): Promise<FieldEntryState> {
  const actionId = val(formData, "action_id");
  if (!actionId) redirect("/technician");

  const values: Record<string, string> = {};
  for (const key of FORM_FIELDS) values[key] = val(formData, key);
  const fail = (error: string): FieldEntryState => ({ error, values });

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("organization_id")
    .eq("id", user.id)
    .single();
  const orgId: string | undefined = profile?.organization_id;
  if (!orgId) redirect("/signin");

  // The page hides the form once a visit closes the work order, but a second
  // tab or a double submit can still get here. A closed job takes no more
  // visits.
  const { data: current } = await db
    .from("actions")
    .select("status")
    .eq("id", actionId)
    .maybeSingle();
  if (current?.status === "completed" || current?.status === "cancelled") {
    return fail(
      `This work order is already ${current.status}, so this visit was not saved again.`,
    );
  }

  const startedAt = parisLocalToISO(values.start_time);
  const endedAt = parisLocalToISO(values.end_time);
  const notes = values.notes;
  const outcome = values.outcome || "successful";
  const failureReason = values.failure_reason;
  const techSignature = values.technician_signature;
  const photosRaw = values.photos;

  const customFields: Record<string, string> = {};
  for (const key of CUSTOM_FIELD_MODULES) {
    const v = values[key];
    if (v) customFields[key] = v;
  }

  // Storage paths in the field-photos bucket, one per line.
  const attachments = photosRaw
    ? photosRaw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  let durationMinutes: number | null = null;
  if (startedAt && endedAt) {
    const ms = new Date(endedAt).getTime() - new Date(startedAt).getTime();
    if (!isNaN(ms) && ms > 0) durationMinutes = Math.round(ms / 60000);
  }

  const { error } = await db.from("action_entries").insert({
    action_id: actionId,
    technician_id: user.id,
    organization_id: orgId,
    started_at: startedAt,
    ended_at: endedAt,
    duration_minutes: durationMinutes,
    outcome,
    failure_reason: failureReason || null,
    notes: notes || null,
    custom_fields: customFields,
    attachments,
    technician_signature: techSignature || null,
    submitted_at: new Date().toISOString(),
  });

  if (error) {
    // The raw database message means nothing on site; keep it for the logs.
    console.error("submitFieldEntry: insert failed", error.message);
    return fail(
      "We couldn't save this visit. Check your connection and try again — your answers are still here.",
    );
  }

  // Advance the parent action's status based on outcome
  const newStatus =
    outcome === "successful"
      ? "completed"
      : outcome === "cancelled"
        ? "cancelled"
        : "in_progress";
  await db
    .from("actions")
    .update({
      status: newStatus,
      actual_end: outcome === "successful" ? endedAt || new Date().toISOString() : null,
    })
    .eq("id", actionId)
    .eq("organization_id", orgId);

  revalidatePath("/technician");
  redirect("/technician?success=Visit+submitted");
}
