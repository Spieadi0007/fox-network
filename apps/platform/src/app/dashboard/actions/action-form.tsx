"use client";
import { formatDay, isoToParisLocal, savedMoment } from "@/lib/format";
import { saveError } from "@/lib/save-error";
import { startValue, withCurrent, withCurrentRecord } from "@/lib/select-options";
import { SaveErrorNote } from "@/components/save-error-note";

import { useTransition, useRef, useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CodeChip, FactChip, FactChips } from "@/components/record";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { createAction, updateAction } from "@fox/supabase/actions/actions";
import type { ActionItem, Project, Location, CustomFieldDefinition, FieldRequirementOverride, ConfigurableFieldOption, WorkflowStep } from "@fox/supabase";
import { CustomFieldsRenderer, extractCustomFields } from "@/components/custom-fields-renderer";
import { Field } from "@/components/ui/field";
import { Loader2 } from "lucide-react";

const fi = "h-12 rounded-xl border-stone-200 px-4 text-sm placeholder:text-stone-400 shadow-none";
const ft = "data-[size=default]:h-12 rounded-xl border-stone-200 px-4 w-full text-sm shadow-none";
const fa = "rounded-xl border-stone-200 px-4 py-3 text-sm placeholder:text-stone-400 min-h-[100px] shadow-none";

const defaults: Record<string, { label: string; value: string }[]> = {
  action_type: [
    { label: "Survey", value: "survey" },
    { label: "Installation", value: "installation" },
    { label: "Inspection", value: "inspection" },
    { label: "Maintenance", value: "maintenance" },
    { label: "Repair", value: "repair" },
    { label: "Testing", value: "testing" },
    { label: "Documentation", value: "documentation" },
    { label: "Other", value: "other" },
  ],
  action_status: [
    { label: "Pending", value: "pending" },
    { label: "Scheduled", value: "scheduled" },
    { label: "In Progress", value: "in_progress" },
    { label: "Completed", value: "completed" },
    { label: "Blocked", value: "blocked" },
    { label: "Cancelled", value: "cancelled" },
  ],
  priority: [
    { label: "Low", value: "low" },
    { label: "Medium", value: "medium" },
    { label: "High", value: "high" },
    { label: "Critical", value: "critical" },
  ],
  category: [
    { label: "Electrical", value: "electrical" },
    { label: "Mechanical", value: "mechanical" },
    { label: "Civil", value: "civil" },
    { label: "Network", value: "network" },
    { label: "Safety", value: "safety" },
    { label: "General", value: "general" },
  ],
};

function resolveOptions(fieldKey: string, allOptions: ConfigurableFieldOption[]) {
  const configured = allOptions.filter((o) => o.field_key === fieldKey);
  if (configured.length > 0) return configured.map((o) => ({ label: o.label, value: o.code }));
  return defaults[fieldKey] ?? [];
}

type OrgMember = { id: string; name: string | null; email: string; role: string };

const SYSTEM_REQUIRED: Record<string, boolean> = { name: true, status: true, action_type: true, project_id: true };

const DEFAULT_REQUIRED: Record<string, boolean> = {
  name: true, project_id: true, action_type: true, status: true, priority: true,
};



function formatDateTime(d: string) {
  return formatDay(d) ?? "";
}

export function ActionForm({
  action,
  projects,
  locations,
  assets = [],
  members = [],
  customFieldDefinitions = [],
  fieldOverrides = [],
  fieldOptions = [],
  workflowSteps = [],
}: {
  action?: ActionItem;
  projects: Project[];
  locations: Location[];
  assets?: { id: string; name: string; asset_tag: string | null; location_id: string | null }[];
  members?: OrgMember[];
  customFieldDefinitions?: CustomFieldDefinition[];
  fieldOverrides?: FieldRequirementOverride[];
  fieldOptions?: ConfigurableFieldOption[];
  workflowSteps?: WorkflowStep[];
}) {
  const allActionTypes = resolveOptions("action_type", fieldOptions);
  const actionStatuses = withCurrent(resolveOptions("action_status", fieldOptions), action?.status);
  const priorities = withCurrent(resolveOptions("priority", fieldOptions), action?.priority);
  const categories = withCurrent(resolveOptions("category", fieldOptions), action?.category);

  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const isEdit = !!action;
  const formRef = useRef<HTMLFormElement>(null);
  const [preview, setPreview] = useState<Record<string, string>>({});

  const updatePreview = useCallback(() => {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    const data: Record<string, string> = {};
    fd.forEach((v, k) => { data[k] = v as string; });
    setPreview(data);
  }, []);

  useEffect(() => { updatePreview(); }, [updatePreview]);

  // Filter action types by workflow when a project is selected
  const actionTypes = useMemo(() => {
    const current = action?.action_type;
    const selectedProject = projects.find((p) => p.id === preview.project_id);
    if (!selectedProject || workflowSteps.length === 0) return withCurrent(allActionTypes, current);
    const stepsForType = workflowSteps.filter((s) => s.project_type_code === selectedProject.project_type);
    if (stepsForType.length === 0) return withCurrent(allActionTypes, current);
    const allowedCodes = new Set(stepsForType.map((s) => s.action_type_code));
    const allowed = allActionTypes.filter((t) => allowedCodes.has(t.value));
    // The workflow can name only types this organisation no longer has. A type
    // is required, so an empty list would make the job impossible to save.
    return withCurrent(allowed.length > 0 ? allowed : allActionTypes, current);
  }, [allActionTypes, workflowSteps, projects, preview.project_id, action?.action_type]);

  function isRequired(field: string) {
    if (SYSTEM_REQUIRED[field]) return true;
    const override = fieldOverrides.find((o) => o.field_name === field);
    if (override) return override.required;
    return !!DEFAULT_REQUIRED[field];
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const tagsRaw = (form.get("tags") as string) || "";
    setError(null);

    startTransition(async () => {
      const values = {
        name: form.get("name") as string,
        description: (form.get("description") as string) || null,
        project_id: form.get("project_id") as string,
        location_id: (form.get("location_id") as string) || null,
        asset_id: (form.get("asset_id") as string) || null,
        action_type: form.get("action_type") as string,
        status: form.get("status") as string,
        priority: form.get("priority") as string,
        category: (form.get("category") as string) || null,
        assigned_to: (form.get("assigned_to") as string) || null,
        due_date: savedMoment(form.get("due_date"), action?.due_date),
        scheduled_start: savedMoment(form.get("scheduled_start"), action?.scheduled_start),
        scheduled_end: savedMoment(form.get("scheduled_end"), action?.scheduled_end),
        actual_start: savedMoment(form.get("actual_start"), action?.actual_start),
        actual_end: savedMoment(form.get("actual_end"), action?.actual_end),
        estimated_duration_min: form.get("estimated_duration_min") ? Number(form.get("estimated_duration_min")) : null,
        actual_duration_min: form.get("actual_duration_min") ? Number(form.get("actual_duration_min")) : null,
        estimated_cost: form.get("estimated_cost") ? Number(form.get("estimated_cost")) : null,
        actual_cost: form.get("actual_cost") ? Number(form.get("actual_cost")) : null,
        notes: (form.get("notes") as string) || null,
        completion_notes: (form.get("completion_notes") as string) || null,
        tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : [],
        custom_fields: extractCustomFields(form, customFieldDefinitions),
      };

      // Leaving on a failed save would lose what was typed without a word.
      const failed = await saveError(() => (isEdit ? updateAction(action!.id, values) : createAction(values)));
      if (failed) {
        setError(failed);
        return;
      }
      router.push(isEdit ? `/dashboard/actions/${action!.id}` : "/dashboard/actions");
      router.refresh();
    });
  }

  const projectName = projects.find((p) => p.id === preview.project_id)?.name;
  const locationName = locations.find((l) => l.id === preview.location_id)?.name;
  const assignedMember = members.find((m) => m.id === preview.assigned_to);
  // Offer assets at the selected location; fall back to all when none chosen.
  const availableAssets = preview.location_id
    ? assets.filter((a) => a.location_id === preview.location_id)
    : assets;
  // Moving the job to another location clears the asset, which stays behind.
  const locationMoved = !!preview.location_id && preview.location_id !== (action?.location_id ?? "");
  const savedAsset = locationMoved ? null : action?.asset_id;
  const assetOptions = withCurrentRecord(
    availableAssets.map((a) => ({ label: a.name, value: a.id })),
    savedAsset,
    assets.find((a) => a.id === savedAsset)?.name ?? "Current asset (not in this list)",
  );
  const projectOptions = withCurrentRecord(
    projects.map((p) => ({ label: p.name, value: p.id })),
    action?.project_id,
    "Current project (not in this list)",
  );
  const locationOptions = withCurrentRecord(
    locations.map((l) => ({ label: l.name, value: l.id })),
    action?.location_id,
    "Current location (not in this list)",
  );
  const assignee = members.find((m) => m.id === action?.assigned_to);
  const technicianOptions = withCurrentRecord(
    members.filter((m) => m.role === "technician").map((m) => ({ label: m.name || m.email, value: m.id })),
    action?.assigned_to,
    assignee ? assignee.name || assignee.email : "Current person (not in this list)",
  );
  // The types on offer follow the project: keep the choice if it is still there.
  // A new job starts with no type, so that someone has to pick it.
  const typeStart = actionTypes.some((t) => t.value === preview.action_type)
    ? preview.action_type
    : (action?.action_type ?? "");

  return (
    <div className="max-w-5xl space-y-4 px-[26px] pb-10 pt-[22px]">
      <div>
        <p className="text-xs text-stone-400">
          <Link href="/dashboard/actions" className="hover:text-stone-700">Actions</Link>
          <span className="mx-1.5 text-stone-300">/</span>
          {isEdit ? "Edit" : "New"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="font-[family-name:var(--font-heading)] text-[22px] font-bold tracking-[-0.01em] text-stone-900">
            {preview.name || (isEdit ? "Edit action" : "New action")}
          </h1>
          {action?.code && <CodeChip code={action?.code} />}
          {preview.status && (
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium capitalize text-stone-600">
              {preview.status.replace(/_/g, " ")}
            </span>
          )}
        </div>
      </div>

      <form ref={formRef} onSubmit={handleSubmit} onInput={updatePreview} className="space-y-4">
        {/* What the record will be, updating as the form is filled in. */}
        <FactChips>
          {typeStart && <FactChip label="Type"><span className="capitalize">{typeStart.replace(/_/g, " ")}</span></FactChip>}
          {preview.priority && <FactChip label="Priority"><span className="capitalize">{preview.priority}</span></FactChip>}
          {projectName && <FactChip label="Project">{projectName}</FactChip>}
          {locationName && <FactChip label="Location">{locationName}</FactChip>}
          {preview.due_date && <FactChip label="Due">{formatDateTime(preview.due_date)}</FactChip>}
          {assignedMember && <FactChip label="Technician">{assignedMember.name || assignedMember.email}</FactChip>}
        </FactChips>

        {/* Right card - form */}
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="grid grid-cols-2 gap-5">
            <Field label="Action name" required={isRequired("name")} htmlFor="name">
              <Input id="name" className={fi} placeholder="e.g. Replace payment terminal" name="name" required={isRequired("name")} defaultValue={action?.name} />
            </Field>
            <Field label="Code" hint="auto-generated">
              <Input className={`${fi} bg-stone-50 text-stone-500`} placeholder="Auto-generated on save" value={action?.code ?? ""} readOnly tabIndex={-1} />
            </Field>
            <Field label="Project" required={isRequired("project_id")}>
              <Select name="project_id" defaultValue={action?.project_id} required={isRequired("project_id")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projectOptions.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Location">
              <Select name="location_id" defaultValue={action?.location_id ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select location" />
                </SelectTrigger>
                <SelectContent>
                  {locationOptions.map((l) => (
                    <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Asset" hint="the machine being serviced">
              <Select key={locationMoved ? preview.location_id : "saved"} name="asset_id" defaultValue={savedAsset ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select asset" />
                </SelectTrigger>
                <SelectContent>
                  {assetOptions.map((a) => {
                    const tag = assets.find((x) => x.id === a.value)?.asset_tag;
                    return (
                      <SelectItem key={a.value} value={a.value}>
                        {a.label}
                        {tag ? (
                          <span className="text-stone-400 font-[family-name:var(--font-mono)] text-xs ml-1">{tag}</span>
                        ) : null}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Action type" required={isRequired("action_type")}>
              <Select key={actionTypes.map((t) => t.value).join()} name="action_type" defaultValue={typeStart} required={isRequired("action_type")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {actionTypes.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Status">
              <Select name="status" defaultValue={startValue(actionStatuses, action?.status, "pending")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {actionStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Priority">
              <Select name="priority" defaultValue={startValue(priorities, action?.priority, "medium")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent>
                  {priorities.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Category">
              <Select name="category" defaultValue={action?.category ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label} <span className="text-stone-400 font-[family-name:var(--font-mono)] text-xs ml-1">{c.value}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Assigned to">
              <Select name="assigned_to" defaultValue={action?.assigned_to ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select technician" />
                </SelectTrigger>
                <SelectContent>
                  {technicianOptions.map((m) => (
                    <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {/* Scheduling */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Scheduling</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Due date" htmlFor="due_date">
              <Input id="due_date" className={fi} name="due_date" type="datetime-local" defaultValue={isoToParisLocal(action?.due_date)} />
            </Field>
            <Field label="Est. duration" hint="minutes" htmlFor="estimated_duration_min">
              <Input id="estimated_duration_min" className={fi} placeholder="0" name="estimated_duration_min" type="number" min="0" defaultValue={action?.estimated_duration_min ?? ""} />
            </Field>
            <Field label="Scheduled start" htmlFor="scheduled_start">
              <Input id="scheduled_start" className={fi} name="scheduled_start" type="datetime-local" defaultValue={isoToParisLocal(action?.scheduled_start)} />
            </Field>
            <Field label="Scheduled end" htmlFor="scheduled_end">
              <Input id="scheduled_end" className={fi} name="scheduled_end" type="datetime-local" defaultValue={isoToParisLocal(action?.scheduled_end)} />
            </Field>
            <Field label="Actual start" htmlFor="actual_start">
              <Input id="actual_start" className={fi} name="actual_start" type="datetime-local" defaultValue={isoToParisLocal(action?.actual_start)} />
            </Field>
            <Field label="Actual end" htmlFor="actual_end">
              <Input id="actual_end" className={fi} name="actual_end" type="datetime-local" defaultValue={isoToParisLocal(action?.actual_end)} />
            </Field>
            <Field label="Actual duration" hint="minutes" htmlFor="actual_duration_min">
              <Input id="actual_duration_min" className={fi} placeholder="0" name="actual_duration_min" type="number" min="0" defaultValue={action?.actual_duration_min ?? ""} />
            </Field>
          </div>

          {/* Cost */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Cost</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Estimated cost ($)" htmlFor="estimated_cost">
              <Input id="estimated_cost" className={fi} placeholder="0.00" name="estimated_cost" type="number" step="0.01" defaultValue={action?.estimated_cost ?? ""} />
            </Field>
            <Field label="Actual cost ($)" htmlFor="actual_cost">
              <Input id="actual_cost" className={fi} placeholder="0.00" name="actual_cost" type="number" step="0.01" defaultValue={action?.actual_cost ?? ""} />
            </Field>
          </div>

          <Field label="Tags" hint="comma-separated" className="mt-5" htmlFor="tags">
            <Input id="tags" className={`${fi} w-full`} placeholder="e.g. urgent, locker, paris" name="tags" defaultValue={action?.tags?.join(", ") ?? ""} />
          </Field>

          <Field label="Description" hint="optional" className="mt-5" htmlFor="description">
            <Textarea
              id="description"
              className={`${fa} w-full`}
              placeholder="What needs to be done"
              name="description"
              defaultValue={action?.description ?? ""}
            />
          </Field>

          <Field label="Notes" hint="optional" className="mt-5" htmlFor="notes">
            <Textarea
              id="notes"
              className={`${fa} w-full`}
              placeholder="Anything else worth recording"
              name="notes"
              defaultValue={action?.notes ?? ""}
            />
          </Field>

          <Field label="Completion notes" hint="optional" className="mt-5" htmlFor="completion_notes">
            <Textarea
              id="completion_notes"
              className={`${fa} w-full`}
              placeholder="Filled in when the work is done"
              name="completion_notes"
              defaultValue={action?.completion_notes ?? ""}
            />
          </Field>

          {customFieldDefinitions.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-6">
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mb-4">Custom Fields</h3>
              <CustomFieldsRenderer
                definitions={customFieldDefinitions}
                values={(action?.custom_fields as Record<string, unknown>) ?? {}}
              />
            </div>
          )}

          <SaveErrorNote message={error} />

          <div className="flex justify-end mt-8">
            <Button
              type="submit"
              disabled={pending}
              className="h-11 rounded-xl px-8 bg-stone-900 text-white hover:bg-stone-800 text-sm font-medium"
            >
              {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {pending ? "Saving..." : isEdit ? "Save changes" : "Create action"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
