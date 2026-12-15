"use client";

import { useActionState } from "react";
import Link from "next/link";
import {
  saveClientLocation,
  type SiteFormState,
} from "@fox/supabase/actions/client-sites";
import { SubmitButton } from "@/components/ui/submit-button";
import { Card, Notice, buttonPrimary, inputCls, labelCls, linkCls } from "../portal-ui";

export type LocationValues = Partial<
  Record<
    | "id"
    | "name"
    | "address"
    | "city"
    | "state"
    | "zip_code"
    | "country"
    | "contact_name"
    | "contact_phone"
    | "access_instructions",
    string | null
  >
>;

function Field({
  name,
  label,
  value,
  required,
  type = "text",
  placeholder,
}: {
  name: string;
  label: string;
  value?: string | null;
  required?: boolean;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className={labelCls}>
        {label}
        {required ? " *" : ""}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        defaultValue={value ?? ""}
        placeholder={placeholder}
        className={inputCls}
      />
    </div>
  );
}

export function LocationForm({ initial }: { initial?: LocationValues }) {
  const [state, formAction] = useActionState<SiteFormState, FormData>(saveClientLocation, {});
  // After a failed save, show what was typed rather than what was stored.
  const v: LocationValues = state.values ?? initial ?? {};

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-6">
      {initial?.id && <input type="hidden" name="id" value={initial.id} />}
      {state.error && <Notice tone="error">{state.error}</Notice>}

      <Card className="flex flex-col gap-5 p-6">
        <Field name="name" label="Location name" value={v.name} required placeholder="e.g. Paris 15 – rue Lecourbe" />
        <Field name="address" label="Address" value={v.address} required />
        <div className="grid gap-5 sm:grid-cols-3">
          <Field name="zip_code" label="Postcode" value={v.zip_code} required />
          <Field name="city" label="City" value={v.city} required />
          <Field name="state" label="Region" value={v.state} required placeholder="Île-de-France" />
        </div>
        <Field name="country" label="Country code" value={v.country ?? "FR"} placeholder="FR" />
      </Card>

      <Card className="flex flex-col gap-5 p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="contact_name" label="Site contact" value={v.contact_name} />
          <Field name="contact_phone" label="Contact phone" value={v.contact_phone} type="tel" />
        </div>
        <div>
          <label htmlFor="access_instructions" className={labelCls}>
            Access instructions
          </label>
          <textarea
            id="access_instructions"
            name="access_instructions"
            rows={3}
            defaultValue={v.access_instructions ?? ""}
            placeholder="Door code, opening hours, who to ask on arrival…"
            className={inputCls}
          />
        </div>
      </Card>

      <div className="flex items-center gap-4">
        <SubmitButton className={buttonPrimary}>
          {initial?.id ? "Save changes" : "Add location"}
        </SubmitButton>
        <Link href="/client/locations" className={linkCls}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
