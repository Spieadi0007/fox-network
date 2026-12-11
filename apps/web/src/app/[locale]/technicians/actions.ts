"use server";

import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { createAnonClient } from "@/lib/supabase";
import {
  sendTechnicianToAirtable,
  type TechnicianFile,
  type TechnicianRecord,
} from "@/lib/airtable";
import { routing, type Locale } from "@/i18n/routing";
import { site } from "@/lib/site";
import { sendEmail } from "@/lib/email";
import { buildTechnicianConfirmation } from "./confirmation-email";
import {
  MAX_QUALIFICATIONS,
  MAX_QUALIFICATION_LENGTH,
  MAX_DOCUMENTS,
  MAX_TOTAL_BYTES,
  fileType,
  normalizeLinkedIn,
} from "./documents";

export type TechnicianState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Field-level errors, keyed by input name. */
  fieldErrors?: Record<string, string>;
  /** What was typed, so a failed submit doesn't make someone retype it. */
  values?: Record<string, string>;
  qualifications?: string[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Digits, spaces and the usual separators, at least 6 digits in all.
const PHONE = /^\+?[\d\s().-]{6,}$/;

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
      "experience", "linkedin",
    ].map((k) => [k, raw(k)]),
  );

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

  // Additional info, all optional.
  // Typed freely; blanks and repeats dropped.
  const qualifications = [
    ...new Map(
      formData
        .getAll("qualifications")
        .map((q) => String(q).trim().slice(0, MAX_QUALIFICATION_LENGTH))
        .filter(Boolean)
        .map((q) => [q.toLowerCase(), q] as const),
    ).values(),
  ].slice(0, MAX_QUALIFICATIONS);
  const linkedin = values.linkedin ? normalizeLinkedIn(values.linkedin) : null;
  if (values.linkedin && !linkedin) fieldErrors.linkedin = t("errorLinkedin");

  const picked = (key: string) =>
    formData.getAll(key).filter((f): f is File => f instanceof File && f.size > 0);
  const resume = picked("resume").slice(0, 1);
  const documents = picked("documents");
  if (documents.length > MAX_DOCUMENTS) {
    fieldErrors.documents = t("errorTooManyFiles", { max: MAX_DOCUMENTS });
  }
  for (const [key, files] of [["resume", resume], ["documents", documents]] as const) {
    if (files.some((f) => !fileType(f))) fieldErrors[key] = t("errorFileType");
  }
  if ([...resume, ...documents].reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) {
    fieldErrors.documents = t("errorFilesTooBig");
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { status: "error", fieldErrors, values, qualifications };
  }

  // Read the files now: the copy to Airtable runs after the response.
  const files: TechnicianFile[] = await Promise.all(
    [
      ...resume.map((f) => ({ f, kind: "resume" as const })),
      ...documents.map((f) => ({ f, kind: "document" as const })),
    ].map(async ({ f, kind }) => ({
      kind,
      filename: f.name.slice(-120),
      contentType: fileType(f)!,
      bytes: new Uint8Array(await f.arrayBuffer()),
    })),
  );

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
    linkedin,
    qualifications,
    experience: EXPERIENCE.has(values.experience) ? values.experience : null,
    locale,
  };

  // Our own id, so the files can sit in the application's folder before the
  // row exists (the website may add rows, not read them back).
  const id = crypto.randomUUID();
  const supabase = createAnonClient();

  // Files are a bonus: one that fails to store is logged, not a failed sign-up.
  const stored = await Promise.all(
    files.map(async (file, i) => {
      const safe = file.filename.replace(/[^\w.-]+/g, "_");
      const path = `applications/${id}/${file.kind}-${i + 1}-${safe}`;
      const { error } = await supabase.storage
        .from("technician-documents")
        .upload(path, file.bytes, { contentType: file.contentType, upsert: false });
      if (error) {
        console.error("technician document not stored", path, error.message);
        return null;
      }
      return { kind: file.kind, path };
    }),
  );
  const resumePath = stored.find((s) => s?.kind === "resume")?.path ?? null;
  const documentPaths = stored.flatMap((s) => (s?.kind === "document" ? [s.path] : []));

  try {
    const { error } = await supabase.from("technician_applications").insert({
      id,
      linkedin_url: alert.linkedin,
      qualifications: alert.qualifications,
      resume_path: resumePath,
      document_paths: documentPaths,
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
      qualifications,
    };
  }

  // Both go after the response: the copy to Airtable (whose automation posts
  // to Slack) and the "thanks, we'll call you" email to the technician.
  after(async () => {
    await Promise.all([
      sendTechnicianToAirtable(alert, files),
      sendEmail(
        buildTechnicianConfirmation({ to: alert.email, firstName: alert.firstName, locale }),
      ).then((r) => {
        if (!r.sent) console.error("technician confirmation email not sent:", r.reason);
      }),
    ]);
  });

  return { status: "success" };
}
