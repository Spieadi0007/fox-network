"use server";

import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { createAnonClient } from "@/lib/supabase";
import { sendTechnicianToAirtable, type TechnicianRecord } from "@/lib/airtable";
import { routing, type Locale } from "@/i18n/routing";
import { site } from "@/lib/site";
import { sendEmail } from "@/lib/email";
import { buildTechnicianConfirmation } from "./confirmation-email";

export type TechnicianState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Field-level errors, keyed by input name. */
  fieldErrors?: Record<string, string>;
  /** What was typed, so a failed submit doesn't make someone retype it. */
  values?: Record<string, string>;
  workTypes?: string[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Digits, spaces and the usual separators, at least 6 digits in all.
const PHONE = /^\+?[\d\s().-]{6,}$/;

const WORK_TYPES = new Set(["lockers", "atms", "ev_chargers", "other"]);
const EXPERIENCE = new Set(["under_2", "2_5", "5_10", "10_plus"]);

/**
 * "Become a FoxNetwork technician" on the landing site.
 *
 * Supabase is the record: the visitor is told it worked only once the row is
 * in. The copy to Airtable (where the team works the list, and whose
 * automation posts to Slack) goes afterwards, off the response, so a slow
 * Airtable never costs us the sign-up or keeps the technician waiting.
 */
export async function registerTechnician(
  _prev: TechnicianState,
  formData: FormData,
): Promise<TechnicianState> {
  const raw = (key: string) => (formData.get(key) as string | null)?.trim() ?? "";

  const submitted = raw("locale");
  const locale: Locale = routing.locales.includes(submitted as Locale)
    ? (submitted as Locale)
    : routing.defaultLocale;
  const t = await getTranslations({ locale, namespace: "technicians.form" });

  const values = Object.fromEntries(
    [
      "firstName", "lastName", "email", "phone",
      "city", "address", "postcode", "countryCode", "lat", "lon",
      "experience", "workOther",
    ].map((k) => [k, raw(k)]),
  );
  const workTypes = formData
    .getAll("workTypes")
    .map(String)
    .filter((w) => WORK_TYPES.has(w));

  const fieldErrors: Record<string, string> = {};
  if (!values.firstName) fieldErrors.firstName = t("errorRequired");
  if (!values.lastName) fieldErrors.lastName = t("errorRequired");
  if (!values.email) fieldErrors.email = t("errorRequired");
  else if (!EMAIL.test(values.email)) fieldErrors.email = t("errorEmail");
  if (!values.phone) fieldErrors.phone = t("errorRequired");
  else if (!PHONE.test(values.phone) || values.phone.replace(/\D/g, "").length < 6) {
    fieldErrors.phone = t("errorPhone");
  }
  if (!values.city) fieldErrors.city = t("errorCity");
  if (workTypes.length === 0) fieldErrors.workTypes = t("errorWorkTypes");
  // "Other" only means something with what the other equipment is.
  const workOther = workTypes.includes("other") ? values.workOther.slice(0, 200) : "";
  if (workTypes.includes("other") && !workOther) fieldErrors.workOther = t("errorWorkOther");

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", fieldErrors, values, workTypes };
  }

  const num = (v: string) => (v && Number.isFinite(Number(v)) ? Number(v) : null);
  const alert: TechnicianRecord = {
    firstName: values.firstName,
    lastName: values.lastName,
    email: values.email.toLowerCase(),
    phone: values.phone,
    city: values.city,
    address: values.address || null,
    postcode: values.postcode || null,
    countryCode: values.countryCode ? values.countryCode.toUpperCase().slice(0, 2) : null,
    latitude: num(values.lat),
    longitude: num(values.lon),
    workTypes,
    workOther: workOther || null,
    experience: EXPERIENCE.has(values.experience) ? values.experience : null,
    locale,
  };

  try {
    const supabase = createAnonClient();
    const { error } = await supabase.from("technician_applications").insert({
      first_name: alert.firstName,
      last_name: alert.lastName,
      email: alert.email,
      phone: alert.phone,
      city: alert.city,
      address: alert.address,
      postcode: alert.postcode,
      country_code: alert.countryCode,
      latitude: alert.latitude,
      longitude: alert.longitude,
      work_types: alert.workTypes,
      work_other: alert.workOther,
      experience: alert.experience,
      locale: alert.locale,
    });
    if (error) throw error;
  } catch (err) {
    console.error("technician sign-up failed", err);
    return {
      status: "error",
      message: t("errorGeneric", { email: site.contactEmail }),
      values,
      workTypes,
    };
  }

  // Both go after the response: the copy to Airtable (whose automation posts
  // to Slack) and the "thanks, we'll call you" email to the technician.
  after(async () => {
    await Promise.all([
      sendTechnicianToAirtable(alert),
      sendEmail(
        buildTechnicianConfirmation({ to: alert.email, firstName: alert.firstName, locale }),
      ).then((r) => {
        if (!r.sent) console.error("technician confirmation email not sent:", r.reason);
      }),
    ]);
  });

  return { status: "success" };
}
