import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createServerClient } from "@fox/supabase/client/server";
import { ArrowLeft, MapPin, Box, AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  DEFAULT_DETAIL_FIELDS,
  FIELD_GROUPS,
  FIELD_LABELS,
  MODULE_DEFS,
  isFixedModule,
  type FieldGroupKey,
  jobStage,
  slaState,
} from "@fox/shared";
import { formatDateTime, humanize } from "@/lib/format";
import {
  CLOSED_STATUSES,
  fieldValue,
  priorityStyle,
  statusStyle,
} from "../badges";
import {
  ProcedureRunner,
  type RunnerSection,
  type RunnerStep,
  type CatalogPart,
} from "./procedure-runner";
import { VisitForm } from "./visit-form";
import { JobFlow } from "./job-flow";
import { SlaBadge } from "@/components/sla-badge";

const GROUP_ICON = {
  location: MapPin,
  asset: Box,
  issue: AlertTriangle,
} as const;

type DetailField = { key: string; group: string };

type SubmittedEntry = {
  submitted_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_minutes: number | null;
  outcome: string | null;
  failure_reason: string | null;
  notes: string | null;
};

export default async function WorkOrderDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const { id } = await params;
  const { success, error: stepError } = await searchParams;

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
  const orgId = profile?.organization_id;

  const { data: action } = await db
    .from("actions")
    .select(
      "*, location:locations(*), project:projects(name, location:locations(*))",
    )
    .eq("id", id)
    // Only your own jobs. The database rule (046) says the same; this keeps
    // the page right even before that migration has run.
    .eq("assigned_to", user.id)
    .maybeSingle();
  if (!action) notFound();

  const directLocation = (action.location as Record<string, unknown> | null) ?? null;
  const projectLocation =
    (action.project as { location?: Record<string, unknown> } | null)?.location ?? null;
  const location = directLocation ?? projectLocation;

  // Prefer the action's direct asset_id; else an asset at the location.
  let asset: Record<string, unknown> | null = null;
  if (action.asset_id) {
    const { data: byId } = await db
      .from("assets")
      .select("*")
      .eq("id", action.asset_id)
      .limit(1);
    asset = byId?.[0] ?? null;
  }
  if (!asset && location?.id) {
    const { data: byLoc } = await db
      .from("assets")
      .select("*")
      .eq("location_id", location.id)
      .limit(1);
    asset = byLoc?.[0] ?? null;
  }

  // Config for this action type (fall back to defaults)
  const { data: cfg } = await db
    .from("field_app_config")
    .select("detail_fields, enabled_modules")
    .eq("organization_id", orgId)
    .eq("action_type_code", action.action_type)
    .maybeSingle();

  const detailFields: DetailField[] =
    cfg?.detail_fields?.length ? cfg.detail_fields : DEFAULT_DETAIL_FIELDS;
  const enabledModules: Record<string, boolean> = cfg?.enabled_modules ?? {};

  // A service type can hold several SOPs, each scoped to a client and an
  // asset type ("" = all). This visit gets the most specific live one: client
  // and asset type both matching, then client only, then asset type only,
  // then the general one. The scope index allows one live SOP per scope, so
  // there is never a tie.
  const { data: candidates } = await db
    .from("procedure_templates")
    .select(
      `name, client_code, asset_type_code,
       procedure_sections ( id, title, position,
         procedure_steps ( id, position, label, step_type, required, units, help,
                           captures_parts, suggested_parts, spec_target, spec_min,
                           spec_max, applies_when )
       )`,
    )
    .eq("organization_id", orgId)
    .eq("action_type_code", action.action_type)
    .eq("is_active", true);

  const siteClient = (location?.client as string | undefined) ?? "";
  const assetType = (asset?.asset_type as string | undefined) ?? "";
  type Candidate = {
    name: string;
    client_code: string;
    asset_type_code: string;
    procedure_sections: unknown;
  };
  const specificity = (c: Candidate) => {
    if (c.client_code && c.client_code !== siteClient) return -1;
    if (c.asset_type_code && c.asset_type_code !== assetType) return -1;
    return (c.client_code ? 2 : 0) + (c.asset_type_code ? 1 : 0);
  };
  const procedure = ((candidates ?? []) as Candidate[])
    .filter((c) => specificity(c) >= 0)
    .sort((a, b) => specificity(b) - specificity(a))[0] as Candidate | undefined;

  // The nested select nests steps under `procedure_steps`; the runner wants
  // them as `steps`. Postgres also gives no ordering guarantee through a
  // nested select, and sequence is the whole point of a procedure — so sort
  // both levels explicitly rather than trusting the order they arrive in.
  type RawSection = Omit<RunnerSection, "steps"> & {
    procedure_steps: RunnerStep[] | null;
  };

  const procedureSections: RunnerSection[] = (
    (procedure?.procedure_sections ?? []) as RawSection[]
  )
    .map((s) => ({
      id: s.id,
      title: s.title,
      position: s.position,
      steps: [...(s.procedure_steps ?? [])].sort(
        (a, b) => a.position - b.position,
      ),
    }))
    .sort((a, b) => a.position - b.position)
    .filter((s) => s.steps.length > 0);

  // The parts picker needs something to pick from; only fetch when some step
  // actually consumes materials.
  const needsParts = procedureSections.some((s) =>
    s.steps.some((st) => st.captures_parts),
  );
  const { data: catalogParts } = needsParts
    ? await db
        .from("parts")
        .select("id, part_number, name, unit")
        .eq("organization_id", orgId)
        .eq("is_active", true)
        .order("part_number", { ascending: true })
    : { data: [] as CatalogPart[] };

  // A completed or cancelled job is read-only: show what was submitted
  // rather than a fresh form that would file a second visit.
  const isClosed = CLOSED_STATUSES.includes(action.status as string);
  let lastEntry: SubmittedEntry | null = null;
  let stepCount = 0;
  if (isClosed) {
    const { data: entries } = await db
      .from("action_entries")
      .select(
        "id, submitted_at, started_at, ended_at, duration_minutes, outcome, failure_reason, notes",
      )
      .eq("action_id", id)
      .order("submitted_at", { ascending: false, nullsFirst: false })
      .limit(1);
    const entry = entries?.[0] as (SubmittedEntry & { id: string }) | undefined;
    lastEntry = entry ?? null;
    if (entry) {
      const { count } = await db
        .from("action_entry_steps")
        .select("id", { count: "exact", head: true })
        .eq("entry_id", entry.id);
      stepCount = count ?? 0;
    }
  }

  // Before migration 047 the flow columns don't exist: behave as before, with
  // the report open straight away and no Accept / On my way steps.
  const hasFlow = "accepted_at" in action;
  const stage = hasFlow ? jobStage(action) : isClosed ? "closed" : "on_site";
  const sla = slaState({
    requested_at: (action.requested_at as string | undefined) ?? (action.created_at as string),
    priority: action.priority as string,
    actual_start: action.actual_start as string | null,
    status: action.status as string,
  });

  const fieldsByGroup = (group: FieldGroupKey) =>
    detailFields.filter((f) => f.group === group);

  // Modules to render: always-on + enabled, in catalog order
  const activeModules = MODULE_DEFS.filter(
    (m) => isFixedModule(m.key) || enabledModules[m.key],
  ).filter((m) => m.key !== "chat" && m.key !== "auto_translate");

  return (
    <div>
      <Link
        href="/technician"
        className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition-colors hover:text-stone-700"
      >
        <ArrowLeft className="h-4 w-4" />
        My jobs
      </Link>

      {/* Header */}
      <div className="mt-3 flex items-center justify-between">
        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
          {humanize(action.action_type as string)}
        </span>
        <div className="flex items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${statusStyle(action.status)}`}
          >
            {humanize(action.status as string)}
          </span>
          {sla && <SlaBadge state={sla} />}
          {action.priority && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityStyle(action.priority)}`}
            >
              {humanize(action.priority as string)}
            </span>
          )}
        </div>
      </div>
      <h1 className="mt-2 font-[family-name:var(--font-heading)] text-lg font-bold tracking-tight text-stone-900">
        {(action.name as string) || "Work Order"}
      </h1>
      {action.code && (
        <p className="font-mono text-[11px] text-stone-400">
          {action.code as string}
        </p>
      )}

      {success && (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}
      {stepError && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {stepError}
        </div>
      )}

      <JobFlow
        actionId={id}
        stage={stage}
        place={location as Parameters<typeof JobFlow>[0]["place"]}
        arrivedAt={action.actual_start as string | null}
      />

      {/* Info display — grouped */}
      <div className="mt-5 space-y-3">
        {FIELD_GROUPS.map((group) => {
          const fields = fieldsByGroup(group.key);
          if (fields.length === 0) return null;
          const Icon = GROUP_ICON[group.key];
          return (
            <div
              key={group.key}
              className="overflow-hidden rounded-xl border border-stone-200 bg-white"
            >
              <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50 px-3 py-2">
                <Icon className="h-3.5 w-3.5 text-stone-500" />
                <p className="text-[11px] font-semibold text-stone-600">
                  {group.label}
                </p>
              </div>
              <div className="space-y-1.5 px-3 py-2.5">
                {fields.map((f) => (
                  <div
                    key={f.key}
                    className="flex items-baseline justify-between gap-3"
                  >
                    <span className="shrink-0 text-[11px] text-stone-400">
                      {FIELD_LABELS[f.key] ?? f.key}
                    </span>
                    <span className="text-right text-[12px] font-medium text-stone-800">
                      {fieldValue(f.key, { action, location, asset })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {isClosed ? (
        <SubmittedSummary
          status={action.status as string}
          entry={lastEntry}
          stepCount={stepCount}
          closedAt={action.actual_end as string | null}
        />
      ) : stage !== "on_site" ? (
        <p className="mt-6 rounded-xl border border-dashed border-stone-300 bg-white px-4 py-5 text-center text-xs text-stone-500">
          The report opens once you&apos;re on site.
        </p>
      ) : procedureSections.length > 0 ? (
        /* When this service type has a published procedure, the technician
           works through that instead of the flat module form — completing it
           is what produces the report. */
        <ProcedureRunner
          actionId={id}
          organizationId={orgId}
          procedureName={procedure!.name}
          sections={procedureSections}
          catalogParts={catalogParts ?? []}
        />
      ) : (
        <VisitForm
          actionId={id}
          organizationId={orgId}
          // Only plain data crosses to the client component.
          modules={activeModules.map((m) => ({
            key: m.key,
            label: m.label,
            kind: m.kind,
            placeholder: m.placeholder,
          }))}
        />
      )}
    </div>
  );
}

// ─── Read-only view of a closed job ──────────────────────────────────

function SubmittedSummary({
  status,
  entry,
  stepCount,
  closedAt,
}: {
  status: string;
  entry: SubmittedEntry | null;
  stepCount: number;
  closedAt: string | null;
}) {
  const submittedOn = formatDateTime(entry?.submitted_at ?? closedAt);
  const rows: [string, string | null][] = entry
    ? [
        ["Outcome", humanize(entry.outcome)],
        ["Started", formatDateTime(entry.started_at)],
        ["Finished", formatDateTime(entry.ended_at)],
        [
          "Duration",
          entry.duration_minutes != null
            ? entry.duration_minutes >= 60
              ? `${Math.floor(entry.duration_minutes / 60)} h ${entry.duration_minutes % 60} min`
              : `${entry.duration_minutes} min`
            : null,
        ],
        ["Steps recorded", stepCount > 0 ? String(stepCount) : null],
        ["Reason", entry.failure_reason],
        ["Notes", entry.notes],
      ]
    : [];
  const shown = rows.filter(([, v]) => v);

  return (
    <div className="mt-6 overflow-hidden rounded-xl border border-emerald-200 bg-white">
      <div className="flex items-center gap-2 border-b border-emerald-100 bg-emerald-50 px-3 py-2.5">
        <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
        <p className="text-sm font-medium text-emerald-800">
          {entry
            ? submittedOn
              ? `Visit submitted on ${submittedOn}`
              : "Visit submitted"
            : `This work order is ${humanize(status).toLowerCase()}${submittedOn ? ` (${submittedOn})` : ""}`}
        </p>
      </div>
      {shown.length > 0 && (
        <div className="space-y-1.5 px-3 py-2.5">
          {shown.map(([label, v]) => (
            <div key={label} className="flex items-baseline justify-between gap-3">
              <span className="shrink-0 text-[11px] text-stone-400">{label}</span>
              <span className="whitespace-pre-line text-right text-[12px] font-medium text-stone-800">
                {v}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="border-t border-stone-100 px-3 py-2 text-[11px] text-stone-400">
        Nothing more to log here. If something needs changing, contact your
        dispatcher.
      </p>
    </div>
  );
}
