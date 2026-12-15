/**
 * One way to show dates, times, money and stored codes across the platform.
 *
 * Pages are mostly server components, and on Vercel the server runs in UTC
 * with an en-US locale, so `toLocaleString()` with no arguments gave French
 * clients American dates an hour or two off. Everything here pins the locale
 * and the time zone instead: English wording, day-month order, Paris time,
 * and euros written the French way.
 */

const TIME_ZONE = "Europe/Paris";
const DATE_LOCALE = "en-GB";

type DateInput = string | number | Date | null | undefined;

function toDate(v: DateInput): Date | null {
  if (v == null || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const dateFmt = new Intl.DateTimeFormat(DATE_LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dateTimeFmt = new Intl.DateTimeFormat(DATE_LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "9 Dec 2026" — or null, so callers can show their own empty state. */
export function formatDate(v: DateInput): string | null {
  const d = toDate(v);
  return d ? dateFmt.format(d) : null;
}

/** "9 Dec 2026, 10:00" in Paris time. */
export function formatDateTime(v: DateInput): string | null {
  const d = toDate(v);
  return d ? dateTimeFmt.format(d) : null;
}

/**
 * A plain calendar date stored as "YYYY-MM-DD" (due dates, start dates).
 * Parsed at noon UTC so no time zone can push it onto the neighbouring day.
 */
export function formatDay(v: string | null | undefined): string | null {
  if (!v) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatDate(`${v}T12:00:00Z`) : formatDate(v);
}

/** "1 234,00 €". Pass cents with `{ cents: true }` (invoices store cents). */
export function formatMoney(
  v: number | string | null | undefined,
  { cents = false, currency = "EUR", decimals }: { cents?: boolean; currency?: string; decimals?: number } = {},
): string | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (Number.isNaN(n)) return null;
  const amount = cents ? n / 100 : n;
  const whole = decimals ?? (Number.isInteger(amount) ? 0 : 2);
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    minimumFractionDigits: whole,
    maximumFractionDigits: whole,
  }).format(amount);
}

/**
 * A stored code shown to people: "ev_charger" → "EV charger",
 * "in_progress" → "In progress". Known acronyms keep their capitals.
 */
const ACRONYMS: Record<string, string> = { ev: "EV", atm: "ATM", sla: "SLA", sop: "SOP", iot: "IoT", hvac: "HVAC" };

export function humanize(v: string | null | undefined): string {
  if (!v) return "";
  const words = v.replace(/[_-]+/g, " ").trim().split(/\s+/);
  return words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (ACRONYMS[lower]) return ACRONYMS[lower];
      return i === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
    })
    .join(" ");
}

/**
 * <input type="datetime-local"> gives "2026-12-09T10:00" with no offset.
 * Read it as Paris time and return a full ISO string, so a server running in
 * UTC stores the moment the technician meant.
 */
export function parisLocalToISO(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[];
  // Guess UTC, see what Paris reads at that instant, correct by the difference.
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (at: number) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(at));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - at;
  };
  // Twice: on the nights the clocks change, the first answer can land on the
  // other side of the change, where the offset differs.
  return new Date(guess - offset(guess - offset(guess))).toISOString();
}

/**
 * The other way round: a stored moment as the "YYYY-MM-DDTHH:MM" a
 * <input type="datetime-local"> wants, on a Paris clock.
 */
export function isoToParisLocal(v: DateInput): string {
  const d = toDate(v);
  if (!d) return "";
  // sv-SE writes "2026-12-09 10:00".
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(d)
    .replace(" ", "T");
}

/** The calendar day in Paris, "YYYY-MM-DD", for comparing days. */
export function parisDay(v: DateInput): string {
  return isoToParisLocal(v).slice(0, 10);
}

/**
 * What to save for a datetime-local field. One nobody touched keeps the stored
 * moment exactly: the field has no seconds, and an hour that happens twice
 * when the clocks go back can't be told apart.
 */
export function savedMoment(input: FormDataEntryValue | null, stored: string | null | undefined): string | null {
  const v = typeof input === "string" ? input : "";
  if (stored && v === isoToParisLocal(stored)) return stored;
  return parisLocalToISO(v);
}
