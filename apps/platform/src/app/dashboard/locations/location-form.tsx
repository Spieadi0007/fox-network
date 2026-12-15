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
import { createLocation, updateLocation } from "@fox/supabase/actions/locations";
import type { Location, CustomFieldDefinition, FieldRequirementOverride, ConfigurableFieldOption } from "@fox/supabase";
import { CustomFieldsRenderer, extractCustomFields } from "@/components/custom-fields-renderer";
import { Field } from "@/components/ui/field";
import { SaveErrorNote } from "@/components/save-error-note";
import { saveError } from "@/lib/save-error";
import { startValue, withCurrent } from "@/lib/select-options";
import { Loader2 } from "lucide-react";

const fi = "h-12 rounded-xl border-stone-200 px-4 text-sm placeholder:text-stone-400 shadow-none";
const ft = "data-[size=default]:h-12 rounded-xl border-stone-200 px-4 w-full text-sm shadow-none";
const fa = "rounded-xl border-stone-200 px-4 py-3 text-sm placeholder:text-stone-400 min-h-[100px] shadow-none";

const defaults: Record<string, { label: string; value: string }[]> = {
  client: [],
  location_type: [
    { label: "Commercial", value: "commercial" },
    { label: "Industrial", value: "industrial" },
    { label: "Residential", value: "residential" },
    { label: "Government", value: "government" },
    { label: "Data Center", value: "data_center" },
    { label: "Tower Site", value: "tower_site" },
    { label: "Other", value: "other" },
  ],
  location_status: [
    { label: "Active", value: "active" },
    { label: "Inactive", value: "inactive" },
    { label: "Planned", value: "planned" },
    { label: "Decommissioned", value: "decommissioned" },
  ],
  criticality: [
    { label: "Low", value: "low" },
    { label: "Medium", value: "medium" },
    { label: "High", value: "high" },
    { label: "Critical", value: "critical" },
  ],
  timezone: [
    { label: "Eastern (ET)", value: "America/New_York" },
    { label: "Central (CT)", value: "America/Chicago" },
    { label: "Mountain (MT)", value: "America/Denver" },
    { label: "Pacific (PT)", value: "America/Los_Angeles" },
    { label: "Alaska (AKT)", value: "America/Anchorage" },
    { label: "Hawaii (HST)", value: "Pacific/Honolulu" },
    { label: "UTC", value: "UTC" },
  ],
  country: [
    { label: "United States", value: "US" },
  ],
};

function resolveOptions(fieldKey: string, allOptions: ConfigurableFieldOption[]) {
  const configured = allOptions.filter((o) => o.field_key === fieldKey);
  if (configured.length > 0) return configured.map((o) => ({ label: o.label, value: o.code }));
  return defaults[fieldKey] ?? [];
}

const SYSTEM_REQUIRED: Record<string, boolean> = { name: true, status: true };

const DEFAULT_REQUIRED: Record<string, boolean> = {
  name: true, address: true, city: true, state: true, zip_code: true,
  country: true, client: true, location_type: true, status: true, timezone: true,
};



export function LocationForm({ location, customFieldDefinitions = [], fieldOverrides = [], fieldOptions = [] }: { location?: Location; customFieldDefinitions?: CustomFieldDefinition[]; fieldOverrides?: FieldRequirementOverride[]; fieldOptions?: ConfigurableFieldOption[] }) {
  const clients = withCurrent(resolveOptions("client", fieldOptions), location?.client);
  const locationTypes = withCurrent(resolveOptions("location_type", fieldOptions), location?.location_type);
  const locationStatuses = withCurrent(resolveOptions("location_status", fieldOptions), location?.status);
  const countries = withCurrent(resolveOptions("country", fieldOptions), location?.country);
  const timezones = withCurrent(resolveOptions("timezone", fieldOptions), location?.timezone);
  const criticalityOptions = withCurrent(resolveOptions("criticality", fieldOptions), location?.criticality);

  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const isEdit = !!location;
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
        address: form.get("address") as string,
        city: form.get("city") as string,
        state: form.get("state") as string,
        zip_code: form.get("zip_code") as string,
        country: (form.get("country") as string) || "US",
        client: form.get("client") as string,
        location_type: form.get("location_type") as string,
        status: form.get("status") as string,
        timezone: form.get("timezone") as string,
        region: (form.get("region") as string) || null,
        criticality: form.get("criticality") as string,
        latitude: form.get("latitude") ? Number(form.get("latitude")) : null,
        longitude: form.get("longitude") ? Number(form.get("longitude")) : null,
        notes: (form.get("notes") as string) || null,
        contact_name: (form.get("contact_name") as string) || null,
        contact_phone: (form.get("contact_phone") as string) || null,
        contact_email: (form.get("contact_email") as string) || null,
        access_instructions: (form.get("access_instructions") as string) || null,
        tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : [],
        custom_fields: extractCustomFields(form, customFieldDefinitions),
      };

      // Leaving on a failed save would lose what was typed without a word.
      const failed = await saveError(() => (isEdit ? updateLocation(location!.id, values) : createLocation(values)));
      if (failed) {
        setError(failed);
        return;
      }
      router.push(isEdit ? `/dashboard/locations/${location!.id}` : "/dashboard/locations");
      router.refresh();
    });
  }


  return (
    <div className="max-w-5xl space-y-4 px-[26px] pb-10 pt-[22px]">
      <div>
        <p className="text-xs text-stone-400">
          <Link href="/dashboard/locations" className="hover:text-stone-700">Locations</Link>
          <span className="mx-1.5 text-stone-300">/</span>
          {isEdit ? "Edit" : "New"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2.5">
          <h1 className="font-[family-name:var(--font-heading)] text-[22px] font-bold tracking-[-0.01em] text-stone-900">
            {preview.name || (isEdit ? "Edit location" : "New location")}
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
          {preview.location_type && <FactChip label="Type"><span className="capitalize">{preview.location_type.replace(/_/g, " ")}</span></FactChip>}
          {preview.client && <FactChip label="Client">{preview.client}</FactChip>}
          {preview.criticality && <FactChip label="Criticality"><span className="capitalize">{preview.criticality}</span></FactChip>}
          {preview.city && <FactChip label="City">{preview.city}</FactChip>}
          {preview.contact_name && <FactChip label="Contact">{preview.contact_name}</FactChip>}
        </FactChips>

        {/* Right card - form */}
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="grid grid-cols-2 gap-5">
            <Field label="Location name" required={isRequired("name")} htmlFor="name">
              <Input id="name" className={fi} placeholder="e.g. Carrefour Lyon Part-Dieu" name="name" required={isRequired("name")} defaultValue={location?.name} />
            </Field>
            <Field label="Code" hint="auto-generated">
              <Input className={`${fi} bg-stone-50 text-stone-500`} placeholder="Auto-generated on save" name="code" value={location?.code ?? ""} readOnly tabIndex={-1} />
            </Field>

            {clients.length > 0 ? (
              <Field label="Client" required={isRequired("client")}>
                <Select name="client" required={isRequired("client")} defaultValue={location?.client ?? ""} onValueChange={() => setTimeout(updatePreview, 0)}>
                  <SelectTrigger className={ft}>
                    <SelectValue placeholder="Select client" />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : (
              <input type="hidden" name="client" value={location?.client ?? ""} />
            )}

            <Field label="Location type">
              <Select name="location_type" defaultValue={startValue(locationTypes, location?.location_type, "other")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {locationTypes.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Status">
              <Select name="status" defaultValue={startValue(locationStatuses, location?.status, "active")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  {locationStatuses.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Street address" required={isRequired("address")} className="col-span-2" htmlFor="address">
              <Input id="address" className={fi} placeholder="17 Rue du Docteur Bouchut" name="address" required={isRequired("address")} defaultValue={location?.address} />
            </Field>

            <Field label="City" required={isRequired("city")} htmlFor="city">
              <Input id="city" className={fi} placeholder="Lyon" name="city" required={isRequired("city")} defaultValue={location?.city} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="State / region" required={isRequired("state")} htmlFor="state">
                <Input id="state" className={fi} placeholder="Rhône" name="state" required={isRequired("state")} defaultValue={location?.state} />
              </Field>
              <Field label="Zip code" required={isRequired("zip_code")} htmlFor="zip_code">
                <Input id="zip_code" className={fi} placeholder="69003" name="zip_code" required={isRequired("zip_code")} defaultValue={location?.zip_code} />
              </Field>
            </div>

            <Field label="Country">
              <Select name="country" defaultValue={startValue(countries, location?.country, "US")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select country" />
                </SelectTrigger>
                <SelectContent>
                  {countries.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label} <span className="text-stone-400 font-[family-name:var(--font-mono)] text-xs ml-1">{c.value}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Region / territory" htmlFor="region">
              <Input id="region" className={fi} placeholder="e.g. Île-de-France" name="region" defaultValue={location?.region ?? ""} />
            </Field>
          </div>

          {/* Scheduling & Classification */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Classification</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Timezone">
              <Select name="timezone" defaultValue={startValue(timezones, location?.timezone, "America/New_York")} onValueChange={() => setTimeout(updatePreview, 0)}>
                <SelectTrigger className={ft}>
                  <SelectValue placeholder="Select timezone" />
                </SelectTrigger>
                <SelectContent>
                  {timezones.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label} <span className="text-stone-400 font-[family-name:var(--font-mono)] text-xs ml-1">{tz.value}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Criticality">
              <Select name="criticality" defaultValue={startValue(criticalityOptions, location?.criticality, "medium")} onValueChange={() => setTimeout(updatePreview, 0)}>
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

            <Field label="Latitude" htmlFor="latitude">
              <Input id="latitude" className={fi} placeholder="45.7640" name="latitude" type="number" step="any" defaultValue={location?.latitude ?? ""} />
            </Field>
            <Field label="Longitude" htmlFor="longitude">
              <Input id="longitude" className={fi} placeholder="4.8357" name="longitude" type="number" step="any" defaultValue={location?.longitude ?? ""} />
            </Field>

            <Field label="Tags" hint="comma-separated" className="col-span-2" htmlFor="tags">
              <Input id="tags" className={fi} placeholder="e.g. flagship, high-traffic" name="tags" defaultValue={location?.tags?.join(", ") ?? ""} />
            </Field>
          </div>

          {/* Contact */}
          <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mt-6 mb-4">Contact</h3>
          <div className="grid grid-cols-2 gap-5">
            <Field label="Contact name" htmlFor="contact_name">
              <Input id="contact_name" className={fi} placeholder="Jane Doe" name="contact_name" defaultValue={location?.contact_name ?? ""} />
            </Field>
            <Field label="Contact phone" htmlFor="contact_phone">
              <Input id="contact_phone" className={fi} placeholder="+33 1 23 45 67 89" name="contact_phone" defaultValue={location?.contact_phone ?? ""} />
            </Field>
            <Field label="Contact email" className="col-span-2" htmlFor="contact_email">
              <Input id="contact_email" className={fi} placeholder="jane@company.com" name="contact_email" type="email" defaultValue={location?.contact_email ?? ""} />
            </Field>
          </div>

          <Field label="Access instructions" hint="optional" className="mt-5" htmlFor="access_instructions">
            <Textarea
              id="access_instructions"
              className={`${fa} w-full`}
              placeholder="Gate codes, escort requirements, etc."
              name="access_instructions"
              defaultValue={location?.access_instructions ?? ""}
            />
          </Field>

          <Field label="Notes" hint="optional" className="mt-5" htmlFor="notes">
            <Textarea
              id="notes"
              className={`${fa} w-full`}
              placeholder="Anything else worth recording"
              name="notes"
              defaultValue={location?.notes ?? ""}
            />
          </Field>

          {customFieldDefinitions.length > 0 && (
            <div className="mt-6 border-t border-stone-100 pt-6">
              <h3 className="text-xs font-medium uppercase tracking-wider text-stone-400 mb-4">Custom Fields</h3>
              <CustomFieldsRenderer
                definitions={customFieldDefinitions}
                values={(location?.custom_fields as Record<string, unknown>) ?? {}}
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
              {pending ? "Saving..." : isEdit ? "Save changes" : "Create location"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
