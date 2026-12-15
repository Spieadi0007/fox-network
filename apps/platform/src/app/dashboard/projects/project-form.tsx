"use client";
import { formatDay } from "@/lib/format";

import { useTransition, useRef, useState, useEffect, useCallback } from "react";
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
import { createProject, updateProject } from "@fox/supabase/actions/projects";
import type { Project, Location, CustomFieldDefinition, FieldRequirementOverride, ConfigurableFieldOption } from "@fox/supabase";
import { CustomFieldsRenderer, extractCustomFields } from "@/components/custom-fields-renderer";
import { Field } from "@/components/ui/field";
import { SaveErrorNote } from "@/components/save-error-note";
import { saveError } from "@/lib/save-error";
import { startValue, withCurrent, withCurrentRecord } from "@/lib/select-options";
import { Loader2 } from "lucide-react";

const fi = "h-12 rounded-xl border-stone-200 px-4 text-sm placeholder:text-stone-400 shadow-none";
const ft = "data-[size=default]:h-12 rounded-xl border-stone-200 px-4 w-full text-sm shadow-none";
const fa = "rounded-xl border-stone-200 px-4 py-3 text-sm placeholder:text-stone-400 min-h-[100px] shadow-none";

const defaults: Record<string, { label: string; value: string }[]> = {
  project_type: [
    { label: "Deployment", value: "deployment" },
    { label: "Survey", value: "survey" },
    { label: "Maintenance", value: "maintenance" },
    { label: "Inspection", value: "inspection" },
    { label: "Upgrade", value: "upgrade" },
    { label: "Remediation", value: "remediation" },
  ],
  project_status: [
    { label: "Draft", value: "draft" },
    { label: "Planned", value: "planned" },
    { label: "Active", value: "active" },
    { label: "On Hold", value: "on_hold" },
    { label: "Completed", value: "completed" },
    { label: "Cancelled", value: "cancelled" },
  ],
  priority: [
    { label: "Low", value: "low" },
    { label: "Medium", value: "medium" },
    { label: "High", value: "high" },
    { label: "Critical", value: "critical" },
  ],
};

function resolveOptions(fieldKey: string, allOptions: ConfigurableFieldOption[]) {
  const configured = allOptions.filter((o) => o.field_key === fieldKey);
  if (configured.length > 0) return configured.map((o) => ({ label: o.label, value: o.code }));
  return defaults[fieldKey] ?? [];
}

const SYSTEM_REQUIRED: Record<string, boolean> = { name: true, status: true, project_type: true, location_id: true };

const DEFAULT_REQUIRED: Record<string, boolean> = {
  name: true, location_id: true, project_type: true, status: true,
  priority: true, start_date: true,
};



function formatDate(d: string) {
  return formatDay(d) ?? "";
}

export function ProjectForm({
  project,
  locations,
  customFieldDefinitions = [],
  fieldOverrides = [],
  fieldOptions = [],
}: {
  project?: Project;
  locations: Location[];
  customFieldDefinitions?: CustomFieldDefinition[];
  fieldOverrides?: FieldRequirementOverride[];
  fieldOptions?: ConfigurableFieldOption[];
}) {
  const projectTypes = withCurrent(resolveOptions("project_type", fieldOptions), project?.project_type);
  const projectStatuses = withCurrent(resolveOptions("project_status", fieldOptions), project?.status);
  const priorities = withCurrent(resolveOptions("priority", fieldOptions), project?.priority);
  const locationOptions = withCurrentRecord(
    locations.map((l) => ({ label: l.name, value: l.id })),
    project?.location_id,
    "Current location (not in this list)",
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const isEdit = !!project;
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
        location_id: form.get("location_id") as string,
        project_type: form.get("project_type") as string,
        status: form.get("status") as string,
        priority: form.get("priority") as string,
        start_date: form.get("start_date") as string,
        end_date: (form.get("end_date") as string) || null,
        actual_start_date: (form.get("actual_start_date") as string) || null,
        actual_end_date: (form.get("actual_end_date") as string) || null,
        completion_percentage: form.get("completion_percentage") ? Number(form.get("completion_percentage")) : 0,
        budget: form.get("budget") ? Number(form.get("budget")) : null,
        actual_cost: form.get("actual_cost") ? Number(form.get("actual_cost")) : null,
        tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : [],
        custom_fields: extractCustomFields(form, customFieldDefinitions),
      };

      // Leaving on a failed save would lose what was typed without a word.
      const failed = await saveError(() => (isEdit ? updateProject(project!.id, values) : createProject(values)));
      if (failed) {
        setError(failed);
        return;
      }
      router.push(isEdit ? `/dashboard/projects/${project!.id}` : "/dashboard/projects");
      router.refresh();
    });
  }

  const locationName = locations.find((l) => l.id === preview.location_id)?.name;

  return (
    <div className="max-w-5xl space-y-4 px-[26px] pb-10 pt-[22px]">
      <div>
        <p className="text-xs text-stone-400">
          <Link href="/dashboard/projects" className="hover:text-stone-700">Projects</Link>
          <span className="mx-1.5 text-stone-300">/</span>
          {isEdit ? "Edit" : "New"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="font-[family-name:var(--font-heading)] text-[22px] font-bold tracking-[-0.01em] text-stone-900">
            {preview.name || (isEdit ? "Edit project" : "New project")}
          </h1>
          {preview.code && <CodeChip code={preview.code} />}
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
          {preview.project_type && <FactChip label="Type"><span className="capitalize">{preview.project_type.replace(/_/g, " ")}</span></FactChip>}
          {preview.priority && <FactChip label="Priority"><span className="capitalize">{preview.priority}</span></FactChip>}
          {locationName && <FactChip label="Location">{locationName}</FactChip>}
          {(preview.start_date || preview.end_date) && (
            <FactChip label="Dates">
              {preview.start_date ? formatDate(preview.start_date) : "TBD"} → {preview.end_date ? formatDate(preview.end_date) : "TBD"}
            </FactChip>
          )}
        </FactChips>

        {/* Right card - form */}
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="grid grid-cols-2 gap-5">
            <Field label="Project name" required={isRequired("name")} htmlFor="name">
              <Input id="name" className={fi} placeholder="e.g. Q3 Tower Maintenance" name="name" required={isRequired("name")} defaultValue={project?.name} />
            </Field>
            <Field label="Code" hint="auto-generated">
              <Input className={`${fi} bg-stone-50 text-stone-500`} placeholder="Auto-generated on save" name="code" value={project?.code ?? ""} readOnly tabIndex={-1} />
            </Field>

            <Field label="Location" required={isRequired("location_id")}>
              <Select name="location_id" defaultValue={project?.location_id} required={isRequired("location_id")} onValueChange={() => setTimeout(updatePreview, 0)}>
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
            <Field label="Project type">
              <Select name="project_type" defaultValue={startValue(projectTypes, project?.project_type, "deployment")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {projectTypes.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Status">
              <Select name="status" defaultValue={startValue(projectStatuses, project?.status, "draft")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {projectStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Priority">
              <Select name="priority" defaultValue={startValue(priorities, project?.priority, "medium")} onValueChange={() => setTimeout(updatePreview, 0)}>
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
          </div>

          {/* Timeline */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Timeline</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Start date" required={isRequired("start_date")} htmlFor="start_date">
              <Input id="start_date" className={fi} name="start_date" type="date" required={isRequired("start_date")} defaultValue={project?.start_date} />
            </Field>
            <Field label="End date" htmlFor="end_date">
              <Input id="end_date" className={fi} name="end_date" type="date" defaultValue={project?.end_date ?? ""} />
            </Field>
            <Field label="Actual start" htmlFor="actual_start_date">
              <Input id="actual_start_date" className={fi} name="actual_start_date" type="date" defaultValue={project?.actual_start_date ?? ""} />
            </Field>
            <Field label="Actual end" htmlFor="actual_end_date">
              <Input id="actual_end_date" className={fi} name="actual_end_date" type="date" defaultValue={project?.actual_end_date ?? ""} />
            </Field>
            <Field label="Completion" hint="0–100%" htmlFor="completion_percentage">
              <Input id="completion_percentage" className={fi} placeholder="0" name="completion_percentage" type="number" min="0" max="100" defaultValue={project?.completion_percentage ?? 0} />
            </Field>
          </div>

          {/* Budget */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Budget</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Budget ($)" htmlFor="budget">
              <Input id="budget" className={fi} placeholder="0.00" name="budget" type="number" step="0.01" defaultValue={project?.budget ?? ""} />
            </Field>
            <Field label="Actual cost ($)" htmlFor="actual_cost">
              <Input id="actual_cost" className={fi} placeholder="0.00" name="actual_cost" type="number" step="0.01" defaultValue={project?.actual_cost ?? ""} />
            </Field>
          </div>

          <Field label="Tags" hint="comma-separated" className="mt-5" htmlFor="tags">
            <Input id="tags" className={`${fi} w-full`} placeholder="e.g. priority, tower, q3" name="tags" defaultValue={project?.tags?.join(", ") ?? ""} />
          </Field>

          <Field label="Description" hint="optional" className="mt-5" htmlFor="description">
            <Textarea
              id="description"
              className={`${fa} w-full`}
              placeholder="Add any context for this project"
              name="description"
              defaultValue={project?.description ?? ""}
            />
          </Field>

          {customFieldDefinitions.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-6">
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mb-4">Custom Fields</h3>
              <CustomFieldsRenderer
                definitions={customFieldDefinitions}
                values={(project?.custom_fields as Record<string, unknown>) ?? {}}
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
              {pending ? "Saving..." : isEdit ? "Save changes" : "Create project"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
