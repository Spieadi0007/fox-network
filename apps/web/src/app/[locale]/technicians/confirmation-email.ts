import { escapeHtml, type Email } from "@/lib/email";
import { site } from "@/lib/site";

/**
 * "Thanks, we'll call you": sent to a technician the moment they register,
 * alongside the team's Slack alert. In the language they had picked on the
 * page (FR/EN switch at the top).
 *
 * Inline-styled HTML with a plain-text twin, in the platform invitation's
 * stone palette: mail clients strip <style>, and most open this on a phone.
 */

const COPY = {
  en: {
    subject: "Thanks for registering with FoxNetwork",
    hi: (name: string) => `Hi ${name},`,
    intro:
      "Thanks for registering as a FoxNetwork technician. We've got your details.",
    nextTitle: "What happens next",
    steps: [
      "We call you to talk about your experience and where you work.",
      "If it's a fit, we email you a short form for your documents: ID, SIRET, RC Pro insurance and any certificates.",
      "Once they're checked, you get access to the FoxNetwork app and start receiving jobs near you.",
    ],
    questions: (email: string) =>
      `Questions? Just reply to this email, or write to ${email}.`,
    sign: "The FoxNetwork team",
    why: "You're receiving this because you registered on foxnetwork.io.",
  },
  fr: {
    subject: "Merci pour votre inscription chez FoxNetwork",
    hi: (name: string) => `Bonjour ${name},`,
    intro:
      "Merci pour votre inscription en tant que technicien FoxNetwork. Nous avons bien reçu vos informations.",
    nextTitle: "La suite",
    steps: [
      "Nous vous appelons pour parler de votre expérience et de votre zone d'intervention.",
      "Si votre profil correspond, nous vous envoyons par email un court formulaire pour vos documents : pièce d'identité, SIRET, assurance RC Pro et certifications.",
      "Une fois vérifiés, vous accédez à l'application FoxNetwork et recevez des interventions près de chez vous.",
    ],
    questions: (email: string) =>
      `Une question ? Répondez simplement à cet email, ou écrivez à ${email}.`,
    sign: "L'équipe FoxNetwork",
    why: "Vous recevez cet email car vous vous êtes inscrit sur foxnetwork.io.",
  },
} as const;

export function buildTechnicianConfirmation(input: {
  to: string;
  firstName: string;
  locale: string;
}): Email {
  const c = input.locale === "en" ? COPY.en : COPY.fr;
  const hi = c.hi(input.firstName);
  const questions = c.questions(site.contactEmail);

  const text = [
    hi,
    "",
    c.intro,
    "",
    `${c.nextTitle}:`,
    ...c.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    questions,
    "",
    `— ${c.sign}`,
    "",
    c.why,
  ].join("\n");

  const p = "margin:0 0 16px 0;font-size:15px;line-height:1.65;color:#44403c;";
  const steps = c.steps
    .map(
      (s, i) => `
          <tr>
            <td valign="top" style="padding:0 12px 12px 0;width:24px;">
              <span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:999px;background-color:#1c1917;color:#ffffff;font-size:12px;font-weight:700;text-align:center;">${i + 1}</span>
            </td>
            <td valign="top" style="padding:2px 0 12px 0;font-size:14px;line-height:1.6;color:#44403c;">${escapeHtml(s)}</td>
          </tr>`,
    )
    .join("");

  const html = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fafaf9;margin:0;padding:32px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <tr>
    <td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:14px;">
        <tr>
          <td style="padding:32px 32px 8px 32px;">
            <p style="margin:0;font-size:18px;font-weight:700;color:#1c1917;letter-spacing:-0.02em;">Fox<span style="color:#f97316;">Network</span></p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 0 32px;">
            <p style="${p}">${escapeHtml(hi)}</p>
            <p style="${p}">${escapeHtml(c.intro)}</p>
            <p style="margin:8px 0 12px 0;font-size:13px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#78716c;">${escapeHtml(c.nextTitle)}</p>
            <table role="presentation" cellpadding="0" cellspacing="0">${steps}
            </table>
            <p style="margin:12px 0 16px 0;font-size:14px;line-height:1.6;color:#44403c;">${escapeHtml(questions)}</p>
            <p style="margin:0 0 0 0;font-size:15px;line-height:1.65;color:#1c1917;font-weight:600;">${escapeHtml(c.sign)}</p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 32px 32px;">
            <p style="margin:0;font-size:12px;line-height:1.6;color:#a8a29e;">${escapeHtml(c.why)}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`.trim();

  return {
    to: input.to,
    subject: c.subject,
    html,
    text,
    replyTo: site.contactEmail,
  };
}
