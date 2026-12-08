import { formatDay, formatMoney } from "@/lib/format";
import { getAuthUser } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { getProject } from "@fox/supabase/actions/projects";
import { getActionsByProject } from "@fox/supabase/actions/actions";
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
  RecordLink,
  EmptyRow,
  miniTable,
} from "@/components/record";
import { ProjectDetailClient } from "./project-detail-client";

const day = (v: string | null | undefined) => (v ? formatDay(v) : null);
const euros = (v: number | string | null | undefined) =>
  v == null ? null : formatMoney(v);

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getAuthUser();
  if (!user || !user.organizationId) redirect("/signin");

  const { id } = await params;
  const [{ data: project }, { data: actions }, { data: fieldDefs }] =
    await Promise.all([
      getProject(id),
      getActionsByProject(id),
      getFieldDefinitions(user.organizationId, "projects"),
    ]);

  if (!project) notFound();

  const canEdit = user.role === "admin" || user.role === "manager";

  return (
    <Page>
      <PageHeader
        title={project.name}
        action={<ProjectDetailClient projectId={project.id} canEdit={canEdit} />}
        badges={
          <>
            {project.code && <CodeChip code={project.code} />}
            <StatusBadge value={project.status} />
          </>
        }
      />

      <FactChips>
        <FactChip label="Location" href={`/dashboard/locations/${project.location_id}`}>
          {project.locations?.name ?? "—"}
        </FactChip>
        <FactChip label="Actions">{actions?.length ?? 0}</FactChip>
        <FactChip label="Progress">{project.completion_percentage ?? 0}%</FactChip>
        {project.budget != null && <FactChip label="Budget">{euros(project.budget)}</FactChip>}
      </FactChips>


      <Panel title="Details">
        <FieldGrid>
          <Field label="Type">
            <span className="capitalize">{project.project_type?.replace(/_/g, " ")}</span>
          </Field>
          <Field label="Priority">
            <StatusBadge value={project.priority} />
          </Field>
          <Field label="Progress">
            <div className="flex items-center gap-2">
              <div className="h-1.5 max-w-[220px] flex-1 rounded-full bg-stone-100">
                <div
                  className="h-1.5 rounded-full bg-stone-900"
                  style={{ width: `${project.completion_percentage ?? 0}%` }}
                />
              </div>
              <span className="text-xs tabular-nums text-stone-500">
                {project.completion_percentage ?? 0}%
              </span>
            </div>
          </Field>
          <Field label="Budget">{euros(project.budget)}</Field>
          <Field label="Planned start">{day(project.start_date)}</Field>
          <Field label="Planned end">{day(project.end_date)}</Field>
          <Field label="Actual start">{day(project.actual_start_date)}</Field>
          <Field label="Actual end">{day(project.actual_end_date)}</Field>
          <Field label="Actual cost">{euros(project.actual_cost)}</Field>
          {project.tags?.length > 0 && (
            <Field label="Tags">
              <div className="flex flex-wrap gap-1.5">
                {project.tags.map((tag: string) => (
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
          <Field label="Description" full>
            {project.description && <TextBlock>{project.description}</TextBlock>}
          </Field>
        </FieldGrid>
      </Panel>

      <CustomFieldsDisplay
        definitions={fieldDefs ?? []}
        values={(project.custom_fields as Record<string, unknown>) ?? {}}
      />

      <Panel title={`Actions · ${actions?.length ?? 0}`} flush>
        {actions && actions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className={miniTable.table}>
              <thead>
                <tr className={miniTable.headRow}>
                  <th className={miniTable.th}>ID</th>
                  <th className={miniTable.th}>Name</th>
                  <th className={miniTable.th}>Type</th>
                  <th className={miniTable.th}>Status</th>
                  <th className={miniTable.th}>Priority</th>
                </tr>
              </thead>
              <tbody>
                {actions.map((a: Record<string, string>) => (
                  <tr key={a.id} className={miniTable.row}>
                    <td className={miniTable.code}>{a.code ?? "—"}</td>
                    <td className={miniTable.td}>
                      <RecordLink href={`/dashboard/actions/${a.id}`}>{a.name}</RecordLink>
                    </td>
                    <td className={`${miniTable.td} capitalize`}>
                      {a.action_type?.replace(/_/g, " ")}
                    </td>
                    <td className={miniTable.td}>
                      <StatusBadge value={a.status} />
                    </td>
                    <td className={miniTable.td}>
                      <StatusBadge value={a.priority} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyRow>No actions in this project yet.</EmptyRow>
        )}
      </Panel>
    </Page>
  );
}
