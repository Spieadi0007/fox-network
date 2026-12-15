/**
 * Sending email from the website, through Postmark: the same account and
 * sender the platform uses for its invitations (packages/supabase/src/email),
 * so everything FoxNetwork sends looks like it comes from one place.
 *
 * Postmark's send endpoint is one JSON POST, so this is fetch, not the SDK.
 * A failed email never undoes what triggered it: callers get a result, not
 * an exception.
 */

const POSTMARK_ENDPOINT = "https://api.postmarkapp.com/email";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Where a reply goes, when it shouldn't be the sending address. */
  replyTo?: string;
};

export type SendResult = { sent: true } | { sent: false; reason: string; skipped?: boolean };

export async function sendEmail(email: Email): Promise<SendResult> {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  const from = process.env.POSTMARK_FROM_EMAIL;
  // Not configured is normal locally and on preview deploys.
  if (!token || !from) {
    return { sent: false, skipped: true, reason: "POSTMARK_SERVER_TOKEN or POSTMARK_FROM_EMAIL is not set" };
  }

  try {
    const res = await fetch(POSTMARK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Postmark-Server-Token": token,
      },
      body: JSON.stringify({
        From: from,
        To: email.to,
        ReplyTo: email.replyTo,
        Subject: email.subject,
        HtmlBody: email.html,
        TextBody: email.text,
        MessageStream: "outbound",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { sent: true };
    const body = (await res.json().catch(() => null)) as { ErrorCode?: number; Message?: string } | null;
    return { sent: false, reason: `Postmark ${res.status}: ${body?.Message ?? "no message"}` };
  } catch (cause) {
    return { sent: false, reason: `Could not reach Postmark: ${cause instanceof Error ? cause.message : String(cause)}` };
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
