"use client";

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
import { createAsset, updateAsset } from "@fox/supabase/actions/assets";
import type { Asset, Location, CustomFieldDefinition, FieldRequirementOverride, ConfigurableFieldOption } from "@fox/supabase";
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
  asset_type: [
    { label: "Cable", value: "cable" },
    { label: "Antenna", value: "antenna" },
    { label: "Power Supply", value: "power_supply" },
    { label: "Solar Panel", value: "solar_panel" },
    { label: "Battery", value: "battery" },
    { label: "Generator", value: "generator" },
    { label: "Server", value: "server" },
    { label: "Router", value: "router" },
    { label: "Sensor", value: "sensor" },
    { label: "Meter", value: "meter" },
    { label: "Tool", value: "tool" },
    { label: "Vehicle", value: "vehicle" },
    { label: "Other", value: "other" },
  ],
  asset_status: [
    { label: "Available", value: "available" },
    { label: "Deployed", value: "deployed" },
    { label: "In Maintenance", value: "in_maintenance" },
    { label: "Retired", value: "retired" },
  ],
  asset_condition: [
    { label: "Excellent", value: "excellent" },
    { label: "Good", value: "good" },
    { label: "Fair", value: "fair" },
    { label: "Poor", value: "poor" },
  ],
  criticality: [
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

type OrgMember = { id: string; name: string | null; email: string; role: string };

const SYSTEM_REQUIRED: Record<string, boolean> = { name: true, status: true, asset_type: true, serial_number: true };

const DEFAULT_REQUIRED: Record<string, boolean> = {
  name: true, asset_type: true, serial_number: true, status: true,
};




export function AssetForm({
  asset,
  locations,
  members = [],
  customFieldDefinitions = [],
  fieldOverrides = [],
  fieldOptions = [],
}: {
  asset?: Asset;
  locations: Location[];
  members?: OrgMember[];
  customFieldDefinitions?: CustomFieldDefinition[];
  fieldOverrides?: FieldRequirementOverride[];
  fieldOptions?: ConfigurableFieldOption[];
}) {
  const assetTypes = withCurrent(resolveOptions("asset_type", fieldOptions), asset?.asset_type);
  const assetStatuses = withCurrent(resolveOptions("asset_status", fieldOptions), asset?.status);
  const conditions = withCurrent(resolveOptions("asset_condition", fieldOptions), asset?.condition);
  const criticalityOptions = withCurrent(resolveOptions("criticality", fieldOptions), asset?.criticality);
  const locationOptions = withCurrentRecord(
    locations.map((l) => ({ label: l.name, value: l.id })),
    asset?.location_id,
    "Current location (not in this list)",
  );
  const memberOptions = withCurrentRecord(
    members.map((m) => ({ label: m.name || m.email, value: m.id })),
    asset?.assigned_to,
    "Current person (not in this list)",
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const isEdit = !!asset;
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
      const locationId = form.get("location_id") as string;
      const conditionVal = form.get("condition") as string;

      const values = {
        name: form.get("name") as string,
        asset_tag: (form.get("asset_tag") as string) || null,
        asset_type: form.get("asset_type") as string,
        serial_number: form.get("serial_number") as string,
        status: form.get("status") as string,
        condition: conditionVal || null,
        criticality: form.get("criticality") as string,
        location_id: locationId || null,
        manufacturer: (form.get("manufacturer") as string) || null,
        model: (form.get("model") as string) || null,
        barcode: (form.get("barcode") as string) || null,
        purchase_date: (form.get("purchase_date") as string) || null,
        purchase_cost: form.get("purchase_cost") ? Number(form.get("purchase_cost")) : null,
        install_date: (form.get("install_date") as string) || null,
        warranty_end: (form.get("warranty_end") as string) || null,
        assigned_to: (form.get("assigned_to") as string) || null,
        description: (form.get("description") as string) || null,
        notes: (form.get("notes") as string) || null,
        tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : [],
        custom_fields: extractCustomFields(form, customFieldDefinitions),
      };

      // Leaving on a failed save would lose what was typed without a word.
      const failed = await saveError(() => (isEdit ? updateAsset(asset!.id, values) : createAsset(values)));
      if (failed) {
        setError(failed);
        return;
      }
      router.push(isEdit ? `/dashboard/assets/${asset!.id}` : "/dashboard/assets");
      router.refresh();
    });
  }

  const locationName = locations.find((l) => l.id === preview.location_id)?.name;
  const assignedMember = members.find((m) => m.id === preview.assigned_to);

  return (
    <div className="max-w-5xl space-y-4 px-[26px] pb-10 pt-[22px]">
      <div>
        <p className="text-xs text-stone-400">
          <Link href="/dashboard/assets" className="hover:text-stone-700">Assets</Link>
          <span className="mx-1.5 text-stone-300">/</span>
          {isEdit ? "Edit" : "New"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="font-[family-name:var(--font-heading)] text-[22px] font-bold tracking-[-0.01em] text-stone-900">
            {preview.name || (isEdit ? "Edit asset" : "New asset")}
          </h1>
          {preview.asset_tag && <CodeChip code={preview.asset_tag} />}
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
          {preview.asset_type && <FactChip label="Type"><span className="capitalize">{preview.asset_type.replace(/_/g, " ")}</span></FactChip>}
          {locationName && <FactChip label="Location">{locationName}</FactChip>}
          {preview.serial_number && <FactChip label="Serial">{preview.serial_number}</FactChip>}
          {preview.condition && <FactChip label="Condition"><span className="capitalize">{preview.condition}</span></FactChip>}
          {assignedMember && <FactChip label="Assigned">{assignedMember.name || assignedMember.email}</FactChip>}
        </FactChips>

        {/* Right card - form */}
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="grid grid-cols-2 gap-5">
            <Field label="Asset name" required={isRequired("name")} htmlFor="name">
              <Input id="name" className={fi} placeholder="e.g. HVAC Unit A-204" name="name" required={isRequired("name")} defaultValue={asset?.name} />
            </Field>
            <Field label="Asset tag" hint="internal ID" htmlFor="asset_tag">
              <Input id="asset_tag" className={fi} placeholder="e.g. LK-204" name="asset_tag" defaultValue={asset?.asset_tag ?? ""} />
            </Field>

            <Field label="Asset type">
              <Select name="asset_type" defaultValue={startValue(assetTypes, asset?.asset_type, "other")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {assetTypes.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Serial number" required={isRequired("serial_number")} htmlFor="serial_number">
              <Input id="serial_number" className={fi} placeholder="SN-2024-08712" name="serial_number" required={isRequired("serial_number")} defaultValue={asset?.serial_number} />
            </Field>

            <Field label="Status">
              <Select name="status" defaultValue={startValue(assetStatuses, asset?.status, "available")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {assetStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Condition">
              <Select name="condition" defaultValue={asset?.condition ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select condition" />
                </SelectTrigger>
                <SelectContent>
                  {conditions.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Criticality">
              <Select name="criticality" defaultValue={startValue(criticalityOptions, asset?.criticality, "medium")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select criticality" />
                </SelectTrigger>
                <SelectContent>
                  {criticalityOptions.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Location">
              <Select name="location_id" defaultValue={asset?.location_id ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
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
          </div>

          {/* Identification */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Identification</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Manufacturer" htmlFor="manufacturer">
              <Input id="manufacturer" className={fi} placeholder="e.g. Carrier" name="manufacturer" defaultValue={asset?.manufacturer ?? ""} />
            </Field>
            <Field label="Model" htmlFor="model">
              <Input id="model" className={fi} placeholder="e.g. WeatherMaker 48TC" name="model" defaultValue={asset?.model ?? ""} />
            </Field>
            <Field label="Barcode / QR code" className="col-span-2" htmlFor="barcode">
              <Input id="barcode" className={fi} placeholder="Scan or enter code" name="barcode" defaultValue={asset?.barcode ?? ""} />
            </Field>
          </div>

          {/* Financial & Dates */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Financial & Dates</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Purchase date" htmlFor="purchase_date">
              <Input id="purchase_date" className={fi} name="purchase_date" type="date" defaultValue={asset?.purchase_date ?? ""} />
            </Field>
            <Field label="Purchase cost ($)" htmlFor="purchase_cost">
              <Input id="purchase_cost" className={fi} placeholder="0.00" name="purchase_cost" type="number" step="0.01" defaultValue={asset?.purchase_cost ?? ""} />
            </Field>
            <Field label="Install date" htmlFor="install_date">
              <Input id="install_date" className={fi} name="install_date" type="date" defaultValue={asset?.install_date ?? ""} />
            </Field>
            <Field label="Warranty end" htmlFor="warranty_end">
              <Input id="warranty_end" className={fi} name="warranty_end" type="date" defaultValue={asset?.warranty_end ?? ""} />
            </Field>
          </div>

          {/* Assignment */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Assignment</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Assigned to">
              <Select name="assigned_to" defaultValue={asset?.assigned_to ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select member" />
                </SelectTrigger>
                <SelectContent>
                  {memberOptions.map((m) => (
                    <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Tags" hint="comma-separated" className="mt-5" htmlFor="tags">
            <Input id="tags" className={`${fi} w-full`} placeholder="e.g. locker, paris, fleet-a" name="tags" defaultValue={asset?.tags?.join(", ") ?? ""} />
          </Field>

          <Field label="Description" hint="optional" className="mt-5" htmlFor="description">
            <Textarea
              id="description"
              className={`${fa} w-full`}
              placeholder="What this asset is and where it fits"
              name="description"
              defaultValue={asset?.description ?? ""}
            />
          </Field>

          <Field label="Notes" hint="optional" className="mt-5" htmlFor="notes">
            <Textarea
              id="notes"
              className={`${fa} w-full`}
              placeholder="Anything else worth recording"
              name="notes"
              defaultValue={asset?.notes ?? ""}
            />
          </Field>

          {customFieldDefinitions.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-6">
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mb-4">Custom Fields</h3>
              <CustomFieldsRenderer
                definitions={customFieldDefinitions}
                values={(asset?.custom_fields as Record<string, unknown>) ?? {}}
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
              {pending ? "Saving..." : isEdit ? "Save changes" : "Create asset"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
