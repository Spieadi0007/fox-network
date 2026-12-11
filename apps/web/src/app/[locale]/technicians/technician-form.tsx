"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, Check, CheckCircle2, Paperclip } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import type { Place } from "@/app/api/places/route";
import { registerTechnician, type TechnicianState } from "./actions";
import { PlaceInput } from "./place-input";
import {
  ACCEPT_ATTR,
  CERTIFICATIONS,
  MAX_DOCUMENTS,
  MAX_TOTAL_BYTES,
  fileType,
} from "./documents";

const WORK_TYPES = ["lockers", "atms", "ev_chargers", "other"] as const;
const EXPERIENCE = ["under_2", "2_5", "5_10", "10_plus"] as const;

const labelCls = "block text-sm font-medium text-stone-700";
const inputCls =
  "mt-1.5 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 transition-colors focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand";
const errorInputCls = "border-red-300 focus:border-red-400 focus:ring-red-400";

function Submit() {
  const t = useTranslations("technicians.form");
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white transition-all hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? t("submitting") : t("submit")}
    </button>
  );
}

function Field({
  name,
  label,
  placeholder,
  error,
  type = "text",
  autoComplete,
  defaultValue,
}: {
  name: string;
  label: string;
  placeholder?: string;
  error?: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string;
}) {
  const id = `tech-${name}`;
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(inputCls, error && errorInputCls)}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

function FileField({
  name,
  label,
  hint,
  multiple,
  error,
}: {
  name: string;
  label: string;
  hint?: string;
  multiple?: boolean;
  error?: string;
}) {
  const id = `tech-${name}`;
  return (
    <div>
      <label htmlFor={id} className={cn(labelCls, "flex items-center gap-1.5")}>
        <Paperclip className="h-3.5 w-3.5 text-stone-400" aria-hidden />
        {label}
      </label>
      {hint && <p className="mt-0.5 text-xs text-stone-400">{hint}</p>}
      <input
        id={id}
        name={name}
        type="file"
        multiple={multiple}
        accept={ACCEPT_ATTR}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "mt-1.5 block w-full cursor-pointer rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-sm text-stone-500",
          "file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-stone-900 file:px-3.5 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-stone-800",
          error && "border-red-300",
        )}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function TechnicianForm() {
  const t = useTranslations("technicians.form");
  const locale = useLocale();
  const [state, formAction] = useActionState<TechnicianState, FormData>(registerTechnician, {
    status: "idle",
  });

  const v = state.values ?? {};
  // The picked city and address, with the details the map gave us. Kept in
  // state so they survive a failed submit along with everything else.
  const [city, setCity] = useState<Place | null>(null);
  const [address, setAddress] = useState<Place | null>(null);
  const [work, setWork] = useState<string[]>([]);
  // Checked here before sending, so a too-big file doesn't cost a round trip
  // (and the files with it: a browser can't refill a file input).
  const [fileError, setFileError] = useState<string | null>(null);

  // The thanks card is much shorter than the form it replaces, so on a long
  // page it can end up above the fold or under the header. Bring it to view.
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "success") {
      doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [state.status]);

  if (state.status === "success") {
    return (
      <div
        ref={doneRef}
        className="scroll-mt-24 rounded-2xl border border-stone-200/80 bg-white/80 p-8 text-center shadow-xl shadow-stone-200/40 backdrop-blur-xl"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
        </div>
        <h2 className="mt-4 font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-stone-900">
          {t("successTitle")}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-stone-500">{t("successBody")}</p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:brightness-90"
        >
          {t("successBack")}
        </Link>
      </div>
    );
  }

  const fe = state.fieldErrors ?? {};
  // After a failed submit the server sends back what was ticked.
  const ticked = state.workTypes && work.length === 0 ? state.workTypes : work;
  const near = city ? { lat: city.lat, lon: city.lon } : null;
  const country = address?.countryCode ?? city?.countryCode ?? v.countryCode ?? "";

  return (
    <div
      id="register"
      className="scroll-mt-24 rounded-2xl border border-stone-200/80 bg-white/80 p-6 shadow-xl shadow-stone-200/40 backdrop-blur-xl sm:p-8"
    >
      <h2 className="font-[family-name:var(--font-heading)] text-xl font-bold tracking-tight text-stone-900">
        {t("title")}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-stone-500">{t("subtitle")}</p>

      {state.status === "error" && state.message && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      )}

      <form
        action={formAction}
        onSubmit={(e) => {
          const data = new FormData(e.currentTarget);
          const files = ["resume", "documents"].flatMap((k) =>
            data.getAll(k).filter((f): f is File => f instanceof File && f.size > 0),
          );
          const docs = data.getAll("documents").filter((f) => f instanceof File && f.size > 0);
          const problem =
            docs.length > MAX_DOCUMENTS
              ? t("errorTooManyFiles", { max: MAX_DOCUMENTS })
              : files.some((f) => !fileType(f))
                ? t("errorFileType")
                : files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES
                  ? t("errorFilesTooBig")
                  : null;
          setFileError(problem);
          if (problem) e.preventDefault();
        }}
        className="mt-6 space-y-4"
      >
        <input type="hidden" name="locale" value={locale} />
        {/* What the map knows about the picked place. */}
        <input type="hidden" name="countryCode" value={country} />
        <input type="hidden" name="postcode" value={address?.postcode ?? v.postcode ?? ""} />
        <input type="hidden" name="lat" value={(address ?? city)?.lat ?? v.lat ?? ""} />
        <input type="hidden" name="lon" value={(address ?? city)?.lon ?? v.lon ?? ""} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="firstName"
            label={t("firstName")}
            autoComplete="given-name"
            defaultValue={v.firstName}
            error={fe.firstName}
          />
          <Field
            name="lastName"
            label={t("lastName")}
            autoComplete="family-name"
            defaultValue={v.lastName}
            error={fe.lastName}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="email"
            type="email"
            label={t("email")}
            placeholder={t("emailPlaceholder")}
            autoComplete="email"
            defaultValue={v.email}
            error={fe.email}
          />
          <Field
            name="phone"
            type="tel"
            label={t("phone")}
            placeholder={t("phonePlaceholder")}
            autoComplete="tel"
            defaultValue={v.phone}
            error={fe.phone}
          />
        </div>

        <PlaceInput
          id="tech-city"
          name="city"
          kind="city"
          lang={locale}
          label={t("city")}
          placeholder={t("cityPlaceholder")}
          hint={t("cityHint")}
          noResults={t("noResults")}
          defaultValue={v.city}
          error={fe.city}
          onPick={(p) => {
            setCity(p);
            setAddress(null);
          }}
          onType={() => setCity(null)}
          inputClassName={cn(inputCls, fe.city && errorInputCls)}
          labelClassName={labelCls}
        />

        <PlaceInput
          // A new city starts the address over, so the box is remounted empty.
          key={city ? `${city.label}-${city.lat}` : "no-city"}
          id="tech-address"
          name="address"
          kind="address"
          lang={locale}
          near={near}
          label={t("address")}
          optional={t("optional")}
          placeholder={city ? t("addressPlaceholder", { city: city.label }) : t("addressPlaceholderNoCity")}
          noResults={t("noResults")}
          defaultValue={city ? "" : v.address}
          onPick={(p) => setAddress(p)}
          onType={() => setAddress(null)}
          inputClassName={inputCls}
          labelClassName={labelCls}
        />

        <fieldset>
          <legend className={labelCls}>{t("workTypes")}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {WORK_TYPES.map((w) => {
              const on = ticked.includes(w);
              return (
                <label
                  key={w}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                    on
                      ? "border-stone-900 bg-stone-900 text-white"
                      : "border-stone-200 bg-white text-stone-700 hover:border-stone-300",
                  )}
                >
                  <input
                    type="checkbox"
                    name="workTypes"
                    value={w}
                    checked={on}
                    onChange={(e) =>
                      setWork((cur) => {
                        const base = cur.length === 0 && state.workTypes ? state.workTypes : cur;
                        return e.target.checked ? [...base, w] : base.filter((x) => x !== w);
                      })
                    }
                    className="sr-only"
                  />
                  <span
                    aria-hidden
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      on ? "border-white bg-white text-stone-900" : "border-stone-300",
                    )}
                  >
                    {on && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                  {t(`work.${w}`)}
                </label>
              );
            })}
          </div>
          {fe.workTypes && <p className="mt-1.5 text-xs text-red-600">{fe.workTypes}</p>}
          {ticked.includes("other") && (
            <div className="mt-3">
              <label htmlFor="tech-work-other" className="sr-only">
                {t("workOtherLabel")}
              </label>
              <input
                id="tech-work-other"
                name="workOther"
                type="text"
                maxLength={200}
                // Shown because they just ticked "Other", so they're about to type here.
                autoFocus={work.includes("other")}
                defaultValue={v.workOther}
                placeholder={t("workOtherPlaceholder")}
                aria-invalid={fe.workOther ? true : undefined}
                aria-describedby={fe.workOther ? "tech-work-other-error" : undefined}
                className={cn(inputCls, fe.workOther && errorInputCls)}
              />
              {fe.workOther && (
                <p id="tech-work-other-error" className="mt-1.5 text-xs text-red-600">
                  {fe.workOther}
                </p>
              )}
            </div>
          )}
        </fieldset>

        <div>
          <label htmlFor="tech-experience" className={labelCls}>
            {t("experience")}
          </label>
          <select id="tech-experience" name="experience" defaultValue={v.experience ?? ""} className={inputCls}>
            <option value="">{t("experiencePlaceholder")}</option>
            {EXPERIENCE.map((e) => (
              <option key={e} value={e}>
                {t(`years.${e}`)}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
          <legend className="px-1 text-sm font-medium text-stone-700">
            {t("additionalTitle")} <span className="font-normal text-stone-400">({t("optional")})</span>
          </legend>
          <div className="space-y-4">
            <Field
              name="linkedin"
              // Not type="url": that refuses "linkedin.com/in/…" without https://.
              type="text"
              label={t("linkedin")}
              placeholder={t("linkedinPlaceholder")}
              autoComplete="url"
              defaultValue={v.linkedin}
              error={fe.linkedin}
            />
            <div>
              <p className={labelCls}>{t("certifications")}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {CERTIFICATIONS.map((c) => (
                  <label
                    key={c}
                    className={cn(
                      "group flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors",
                      "border-stone-200 bg-white text-stone-700 hover:border-stone-300",
                      "has-[:checked]:border-stone-900 has-[:checked]:bg-stone-900 has-[:checked]:text-white",
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand",
                    )}
                  >
                    <input
                      type="checkbox"
                      name="certifications"
                      value={c}
                      defaultChecked={state.certifications?.includes(c)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-stone-300 group-has-[:checked]:border-white group-has-[:checked]:bg-white group-has-[:checked]:text-stone-900"
                    >
                      <Check className="hidden h-3 w-3 group-has-[:checked]:block" strokeWidth={3} />
                    </span>
                    {t(`certs.${c}`)}
                  </label>
                ))}
              </div>
            </div>
            <FileField name="resume" label={t("resume")} error={fe.resume} />
            <FileField
              name="documents"
              label={t("documents")}
              hint={t("documentsHint", { max: MAX_DOCUMENTS })}
              multiple
              error={fe.documents}
            />
            <p className="text-xs text-stone-400">{t("filesHint")}</p>
            {fileError && (
              <p role="alert" className="text-xs text-red-600">
                {fileError}
              </p>
            )}
          </div>
        </fieldset>

        <div className="pt-2">
          <Submit />
          <p className="mt-3 text-center text-xs leading-relaxed text-stone-400">
            {t.rich("consent", {
              privacy: (chunks) => (
                <Link href="/privacy" className="underline hover:text-stone-600">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      </form>
    </div>
  );
}
