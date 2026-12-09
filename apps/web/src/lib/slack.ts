/**
 * Posts to a Slack channel through an incoming webhook.
 *
 * The webhook URL is the secret (anyone holding it can post to the channel),
 * so it lives only in the environment. Without it nothing is sent, which keeps
 * local dev and preview deployments quiet.
 */

export type TechnicianAlert = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  address: string | null;
  postcode: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  workTypes: string[];
  experience: string | null;
  locale: string;
};

const WORK_LABEL: Record<string, string> = {
  lockers: "Parcel lockers",
  atms: "ATMs",
  ev_chargers: "EV chargers",
  other: "Other equipment",
};

const EXPERIENCE_LABEL: Record<string, string> = {
  under_2: "Under 2 years",
  "2_5": "2–5 years",
  "5_10": "5–10 years",
  "10_plus": "10+ years",
};

/** Slack's mrkdwn treats &, < and > as markup. */
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function notifyNewTechnician(t: TechnicianAlert): Promise<boolean> {
  const url = process.env.SLACK_TECHNICIANS_WEBHOOK_URL;
  if (!url) return false;

  const name = esc(`${t.firstName} ${t.lastName}`);
  const where = [t.address, [t.postcode, t.city].filter(Boolean).join(" "), t.countryCode]
    .filter(Boolean)
    .map((s) => esc(String(s)))
    .join(", ");
  const map =
    t.latitude != null && t.longitude != null
      ? ` · <https://www.openstreetmap.org/?mlat=${t.latitude}&mlon=${t.longitude}#map=15/${t.latitude}/${t.longitude}|map>`
      : "";
  const work = t.workTypes.length
    ? t.workTypes.map((w) => WORK_LABEL[w] ?? w).join(", ")
    : "Not given";
  const experience = t.experience ? EXPERIENCE_LABEL[t.experience] ?? t.experience : "Not given";

  const body = {
    // Shown in notifications and wherever blocks can't render.
    text: `New technician sign-up: ${t.firstName} ${t.lastName} (${t.city})`,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: "🧰 New technician sign-up" },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Name*\n${name}` },
          { type: "mrkdwn", text: `*Location*\n${where}${map}` },
          { type: "mrkdwn", text: `*Email*\n<mailto:${esc(t.email)}|${esc(t.email)}>` },
          { type: "mrkdwn", text: `*Phone*\n${esc(t.phone)}` },
          { type: "mrkdwn", text: `*Works on*\n${esc(work)}` },
          { type: "mrkdwn", text: `*Experience*\n${esc(experience)}` },
        ],
      },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `From the website (${t.locale.toUpperCase()})` }],
      },
    ],
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Slack ${res.status}: ${await res.text()}`);
    return true;
  } catch (err) {
    console.error("Slack technician alert failed", err);
    return false;
  }
}
