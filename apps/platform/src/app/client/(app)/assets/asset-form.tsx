"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  saveClientAsset,
  type SiteFormState,
} from "@fox/supabase/actions/client-sites";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Notice, buttonPrimary, inputCls, labelCls, linkCls } from "../portal-ui";
import { STATUS_OPTIONS } from "./status";

export type AssetValues = Partial<
  Record<
    "id" | "name" | "location_id" | "manufacturer" | "model" | "serial_number" | "status" | "notes",
    string | null
  >
>;


export function AssetForm({
  initial,
  locations,
}: {
  initial?: AssetValues;
  locations: { id: string; name: string }[];
}) {
  const [state, formAction] = useActionState<SiteFormState, FormData>(saveClientAsset, {});
  const v: AssetValues = state.values ?? initial ?? {};

  if (locations.length === 0) {
    return (
      <Notice tone="error">
        Add a location first: every piece of equipment belongs to a site.{" "}
        <Link href="/client/locations/new" className="underline">
          Add a location
        </Link>
      </Notice>
    );
  }

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-6">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <Card className="flex flex-col gap-5">
        <div>
          <label htmlFor="name" className={labelCls}>
            Name *
          </label>
          <input
            id="name"
            name="name"
            required
            defaultValue={v.name ?? ""}
            placeholder="e.g. Charger bay 3"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="location_id" className={labelCls}>
            Location *
          </label>
          <select
            id="location_id"
            name="location_id"
            required
            defaultValue={v.location_id ?? ""}
            className={inputCls}
          >
            <option value="" disabled>
              Pick a site…
            </option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="manufacturer" className={labelCls}>
              Manufacturer
            </label>
            <input id="manufacturer" name="manufacturer" defaultValue={v.manufacturer ?? ""} className={inputCls} />
          </div>
          <div>
            <label htmlFor="model" className={labelCls}>
              Model
            </label>
            <input id="model" name="model" defaultValue={v.model ?? ""} className={inputCls} />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="serial_number" className={labelCls}>
              Serial number
            </label>
            <input
              id="serial_number"
              name="serial_number"
              defaultValue={v.serial_number ?? ""}
              placeholder={initial?.id ? "" : "Leave blank if unknown"}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="status" className={labelCls}>
              Status
            </label>
            <select id="status" name="status" defaultValue={v.status ?? "deployed"} className={inputCls}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="notes" className={labelCls}>
            Notes
          </label>
          <textarea id="notes" name="notes" rows={3} defaultValue={v.notes ?? ""} className={inputCls} />
        </div>
      </Card>

      <div className="flex items-center gap-4">
        <SubmitButton className={buttonPrimary}>
          {initial?.id ? "Save changes" : "Add equipment"}
        </SubmitButton>
        <Link href="/client/assets" className={linkCls}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
