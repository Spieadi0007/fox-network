import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { CalendarClock, ChevronRight, MapPin } from "lucide-react";
import {
  DEFAULT_CARD_FIELDS,
  FIELD_LABELS,
  JOB_STAGE_LABEL,
  jobStage,
  slaState,
} from "@fox/shared";
import { SlaBadge } from "@/components/sla-badge";
import { humanize } from "@/lib/format";
import { fieldValue, jobDate, priorityStyle, statusStyle } from "./badges";

const CARD_HEADER_FIELDS = [
  "action_name",
  "action_priority",
  "action_status",
  "action_scheduled_start",
  "action_due_date",
];

const OPEN_STATUSES =["pending", "scheduled", "in_progress", "blocked"];

type CardField = { key: string; group: string };

export default async function TechnicianHome({
  searchParams,
}: {
  searchParams: Promise<{ success?: string }>;
}) {
  const { success } = await searchParams;

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/signin");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: profile } = await db
    .from("profiles")
    .select("name, organization_id")
    .eq("id", user.id)
    .single();
  const orgId = profile?.organization_id;
  const firstName = (profile?.name as string)?.split(" ")[0] ?? "there";

  // Actions assigned to this technician. Resolve the location directly off the
  // action, falling back to its project's location when the action's own
  // location_id is blank.
  const { data: actionsRaw } = await db
    .from("actions")
    .select(
      "*, location:locations(*), project:projects(name, location:locations(*))",
    )
    .eq("assigned_to", user.id)
    .order("due_date", { ascending: true, nullsFirst: false });

  // Attach a single resolved location object per action.
  for (const a of actionsRaw ?? []) {
    const direct = (a as Record<string, unknown>).location as Record<string, unknown> | null;
    const viaProject = (
      (a as Record<string, unknown>).project as { location?: Record<string, unknown> } | null
    )?.location;
    (a as Record<string, unknown>).resolved_location = direct ?? viaProject ?? null;
  }

  const actions: Record<string, unknown>[] = (actionsRaw ?? []).filter(
    (a: Record<string, unknown>) =>
      OPEN_STATUSES.includes(a.status as string),
  );

  // Resolve each action's asset: prefer the action's direct asset_id, else an
  // asset at the resolved location. Both fetched by simple queries (no FK embed)
  // so this is safe whether or not migration 024 (asset_id) has been applied.
  const locationIds = [
    ...new Set(
      actions
        .map((a) => (a.resolved_location as { id?: string } | null)?.id)
        .filter(Boolean),
    ),
  ];
  const assetIds = [
    ...new Set(actions.map((a) => a.asset_id as string | undefined).filter(Boolean)),
  ];

  let assetsByLocation: Record<string, Record<string, unknown>> = {};
  if (locationIds.length > 0) {
    const { data: locAssets } = await db
      .from("assets")
      .select("*")
      .in("location_id", locationIds);
    assetsByLocation = Object.fromEntries(
      (locAssets ?? []).map((as: Record<string, unknown>) => [
        as.location_id as string,
        as,
      ]),
    );
  }

  let assetsById: Record<string, Record<string, unknown>> = {};
  if (assetIds.length > 0) {
    const { data: idAssets } = await db
      .from("assets")
      .select("*")
      .in("id", assetIds);
    assetsById = Object.fromEntries(
      (idAssets ?? []).map((as: Record<string, unknown>) => [as.id as string, as]),
    );
  }

  // Field App configs for this org, keyed by action_type
  const { data: configs } = await db
    .from("field_app_config")
    .select("action_type_code, card_fields")
    .eq("organization_id", orgId);
  const configByType: Record<string, CardField[]> = Object.fromEntries(
    (configs ?? []).map((c: { action_type_code: string; card_fields: CardField[] }) => [
      c.action_type_code,
      c.card_fields,
    ]),
  );

  function cardFieldsFor(actionType: string): CardField[] {
    return configByType[actionType] ?? DEFAULT_CARD_FIELDS;
  }

  return (
    <div>
      <div>
        <p className="font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-stone-900">
          Hey, {firstName}
        </p>
        <p className="mt-0.5 text-sm text-stone-400">
          {actions.length === 0
            ? "No open work orders right now."
            : `You have ${actions.length} open work order${actions.length === 1 ? "" : "s"}.`}
        </p>
      </div>

      {success && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}

      {actions.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <MapPin className="mx-auto h-8 w-8 text-stone-300" />
          <p className="mt-3 text-sm font-medium text-stone-700">All clear</p>
          <p className="mt-1 text-xs text-stone-400">
            New jobs assigned to you will appear here.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {actions.map((action) => {
            const location = action.resolved_location as Record<string, unknown> | null;
            const directAsset = action.asset_id
              ? (assetsById[action.asset_id as string] ?? null)
              : null;
            const asset =
              directAsset ??
              (location?.id ? (assetsByLocation[location.id as string] ?? null) : null);
            const fields = cardFieldsFor(action.action_type as string);
            const priority = action.priority as string;
            const status = action.status as string;
            const when = jobDate(action);
            // Before migration 047 there is no flow to show.
            const stage = "accepted_at" in action ? jobStage(action) : null;
            const sla = slaState({
              requested_at: (action.requested_at as string | undefined) ?? (action.created_at as string),
              priority,
              actual_start: action.actual_start as string | null,
              status,
            });

            const visibleFields = fields
              // Name, status, priority and the date line are already on the
              // card; repeating them in the field list only adds noise.
              .filter((f) => !CARD_HEADER_FIELDS.includes(f.key))
              .slice(0, 4);

            return (
              <Link
                key={action.id as string}
                href={`/technician/${action.id}`}
                className="block rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition-all hover:border-stone-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                    {humanize(action.action_type as string)}
                  </span>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {stage === "offered" ? (
                      <span className="whitespace-nowrap rounded-full bg-fox-orange px-2 py-0.5 text-[10px] font-semibold text-white">
                        New · accept?
                      </span>
                    ) : (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${statusStyle(status)}`}
                      >
                        {stage && stage !== "accepted" ? JOB_STAGE_LABEL[stage] : humanize(status)}
                      </span>
                    )}
                    {sla && <SlaBadge state={sla} />}
                    {priority && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityStyle(priority)}`}
                      >
                        {humanize(priority)}
                      </span>
                    )}
                  </div>
                </div>

                <p className="mt-2 text-sm font-semibold text-stone-900">
                  {(action.name as string) || "Service Action"}
                </p>

                <p
                  className={`mt-1 flex items-center gap-1.5 text-[11px] ${
                    when?.overdue ? "font-medium text-red-600" : "text-stone-500"
                  }`}
                >
                  <CalendarClock className="h-3.5 w-3.5 flex-shrink-0" />
                  {when
                    ? when.overdue
                      ? `Overdue, was due ${when.value}`
                      : `${when.label} ${when.value}`
                    : "No date set"}
                </p>

                <div className="mt-2 space-y-1">
                  {visibleFields.map((f) => (
                    <div
                      key={f.key}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <span className="shrink-0 text-[11px] text-stone-400">
                        {FIELD_LABELS[f.key] ?? f.key}
                      </span>
                      <span className="truncate text-right text-[11px] font-medium text-stone-600">
                        {fieldValue(f.key, {
                          action,
                          location,
                          asset,
                        })}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-end text-[11px] font-medium text-fox-orange">
                  Open
                  <ChevronRight className="h-3.5 w-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
