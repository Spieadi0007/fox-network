/**
 * The optional files on the technician form, shared by the form (which
 * uploads them straight to storage) and the server action (which checks
 * the paths it is given).
 *
 * Files go from the browser to Supabase Storage directly, not through the
 * website, so there's no request-size cap on them: only the bucket's own
 * per-file limit (migration 045).
 */
export const BUCKET = "technician-documents";
export const MAX_DOCUMENTS = 3;
export const ACCEPTED_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/webp",
] as const;
/** For the file picker. HEIC photos often come with no type, hence the extension. */
export const ACCEPT_ATTR = ".pdf,.doc,.docx,.jpg,.jpeg,.png,.heic,.webp";

const BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  webp: "image/webp",
};

/** The file's type, trusting the extension when the browser gave none. */
export function fileType(file: { name: string; type: string }): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const type = file.type || BY_EXTENSION[ext] || "";
  return (ACCEPTED_TYPES as readonly string[]).includes(type) ? type : null;
}

/** A LinkedIn profile URL, tidied, or null if it isn't one. */
export function normalizeLinkedIn(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase();
    if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
    url.protocol = "https:";
    return url.toString().slice(0, 300);
  } catch {
    return null;
  }
}

/** Qualifications are typed in freely, one entry each, up to this many. */
export const MAX_QUALIFICATIONS = 10;
export const MAX_QUALIFICATION_LENGTH = 80;

/** Suggested as they type (keys into technicians.form.certs). */
export const SUGGESTED_QUALIFICATIONS = ["electrical", "irve", "height", "caces", "first_aid"] as const;

/** Where an application's files live: applications/<id>/... */
export const applicationFolder = (id: string) => `applications/${id}/`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isApplicationId = (id: string) => UUID.test(id);

/** A file name safe for a storage path. */
export const safeFileName = (name: string) => name.slice(-120).replace(/[^\w.-]+/g, "_");
