import { formatMoney, formatDateTime } from "@/lib/format";
import { getAuthUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { getAction } from "@fox/supabase/actions/actions";
import { getFieldDefinitions } from "@fox/supabase/actions/custom-fields";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { CustomFieldsDisplay } from "@/components/custom-fields-renderer";
import {
  Page,
  CodeChip,
  FactChips,
  FactChip,
  Panel,
  FieldGrid,
  Field,
  TextBlock,
} from "@/components/record";
import { ActionDetailClient } from "./action-detail-client";
import { Visits } from "./visits";
import { Timeline } from "./timeline";
import { JOB_STAGE_LABEL, SLA_TIER_LABEL, jobStage, slaState } from "@fox/shared";
import { SlaBadge } from "@/components/sla-badge";
import { DispatchRanking } from "@/components/dispatch-ranking";
import { JobPrice } from "@/components/job-price";
import { rankJob } from "@fox/supabase/dispatch";
import { createServerClient } from "@fox/supabase/client/server";

const when = (v: string | null | undefined) => (v ? formatDateTime(v) : null);
const euros = (v: number | string | null | undefined) =>
  v == null ? null : formatMoney(v);

export default async function ActionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const { id } = await params;
  const [{ data: action }, { data: fieldDefs }] = await Promise.all([
    getAction(id),
    getFieldDefinitions(user.organizationId, "actions"),
  ]);

  if (!action) notFound();

  // Staff see who the job should go to, while it is still open and not under way.
  const staff = user.role === "admin" || user.role === "manager";
  const dispatchable =
    staff &&
    ["pending", "scheduled", "blocked"].includes(action.status) &&
    !action.en_route_at &&
    !action.actual_start;
  const ranking = dispatchable
    ? await rankJob(await createServerClient(), user.organizationId, action.id).catch(() => null)
    : null;

  const canEdit =
    user.role === "admin" ||
    user.role === "manager" ||
    (user.role === "technician" && action.assigned_to === user.id);

  const technician = action.assigned_profile?.name ?? action.assigned_profile?.email ?? null;
  const sla = slaState({ ...action, requested_at: action.requested_at ?? action.created_at });
  // Before migration 047 there are no flow timestamps to read a stage from.
  const stage = "accepted_at" in action ? jobStage(action) : null;

  return (
    <Page>
      <PageHeader
        title={action.name}
        action={<ActionDetailClient actionId={action.id} canEdit={canEdit} />}
        badges={
          <>
            {action.code && <CodeChip code={action.code} />}
            <StatusBadge value={action.status} />
          </>
        }
      />

      <FactChips>
        <FactChip label="Project" href={`/dashboard/projects/${action.project_id}`}>
          {action.projects?.name ?? "—"}
        </FactChip>
        {action.location_id && action.locations?.name && (
          <FactChip label="Location" href={`/dashboard/locations/${action.location_id}`}>
            {action.locations.name}
          </FactChip>
        )}
        {action.asset_id && (
          <FactChip label="Asset" href={`/dashboard/assets/${action.asset_id}`}>
            Open
          </FactChip>
        )}
        <FactChip label="SLA">
          {SLA_TIER_LABEL[action.priority] ?? action.priority}
          {sla && (
            <span className="ml-1.5 align-middle">
              <SlaBadge state={sla} />
            </span>
          )}
        </FactChip>
        {technician && (
          <FactChip label="Technician">
            {technician}
            {stage && stage !== "closed" && (
              <span className="ml-1.5 text-stone-500">· {JOB_STAGE_LABEL[stage]}</span>
            )}
          </FactChip>
        )}
      </FactChips>


      {ranking && (
        <section id="dispatch" className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className="border-b border-stone-100 bg-stone-50/60 px-4 py-2.5 text-[13px] font-semibold text-stone-900">
            Dispatch · nearest available certified technician first
          </div>
          <DispatchRanking ranking={ranking} assignedTo={action.assigned_to ?? null} back={`/dashboard/actions/${action.id}`} />
        </section>
      )}

      {staff && action.status !== "cancelled" && <JobPrice orgId={user.organizationId} job={action} />}

      <Visits actionId={action.id} />

      <Timeline actionId={action.id} />

      <Panel title="Details">
        <FieldGrid>
          <Field label="Type">
            <span className="capitalize">{action.action_type?.replace(/_/g, " ")}</span>
          </Field>
          <Field label="Category">
            {action.category && <span className="capitalize">{action.category}</span>}
          </Field>
          <Field label="Due date">{when(action.due_date)}</Field>
          <Field label="Technician">{technician}</Field>
          <Field label="Description of the issue" full>
            {action.description && <TextBlock>{action.description}</TextBlock>}
          </Field>
          {action.tags?.length > 0 && (
            <Field label="Tags" full>
              <div className="flex flex-wrap gap-1.5">
                {action.tags.map((tag: string) => (
                  <span
                    key={tag}
                    className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-600"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </Field>
          )}
        </FieldGrid>
      </Panel>

      <Panel title="Schedule">
        <FieldGrid>
          <Field label="Scheduled start">{when(action.scheduled_start)}</Field>
          <Field label="Scheduled end">{when(action.scheduled_end)}</Field>
          <Field label="Actual start">{when(action.actual_start)}</Field>
          <Field label="Actual end">{when(action.actual_end)}</Field>
          <Field label="Estimated duration">
            {action.estimated_duration_min != null && `${action.estimated_duration_min} min`}
          </Field>
          <Field label="Actual duration">
            {action.actual_duration_min != null && `${action.actual_duration_min} min`}
          </Field>
        </FieldGrid>
      </Panel>

      {(action.estimated_cost != null || action.actual_cost != null) && (
        <Panel title="Cost">
          <FieldGrid>
            <Field label="Estimated cost excl. VAT">{euros(action.estimated_cost)}</Field>
            <Field label="Actual cost excl. VAT">{euros(action.actual_cost)}</Field>
          </FieldGrid>
        </Panel>
      )}

      {(action.notes || action.completion_notes) && (
        <Panel title="Notes">
          <FieldGrid>
            <Field label="Notes" full>
              {action.notes && <TextBlock>{action.notes}</TextBlock>}
            </Field>
            <Field label="Resolution notes (technician)" full>
              {action.completion_notes && <TextBlock>{action.completion_notes}</TextBlock>}
            </Field>
          </FieldGrid>
        </Panel>
      )}

      <CustomFieldsDisplay
        definitions={fieldDefs ?? []}
        values={(action.custom_fields as Record<string, unknown>) ?? {}}
      />
    </Page>
  );
}
