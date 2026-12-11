/**
 * Limits for the optional files on the technician form, shared by the form
 * (to stop a submit early) and the server action (to enforce them).
 *
 * Files travel inside the form submission, and Vercel refuses a request over
 * 4.5 MB, so all files together stay under 4 MB.
 */
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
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
