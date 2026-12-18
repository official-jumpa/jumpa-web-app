/** Support emails: a few messages on the shared layout (`lib/email-layout.ts`). */

import { renderEmail } from "@/lib/email-layout";
import { environment } from "@/lib/environment";
import {
  DEFAULT_SENDBYTE_FROM,
  getSendByteClient,
  SendByteError,
} from "@/lib/sendbyte";
import { SITE } from "@/lib/seo";
import { SUPPORT_EMAIL, supportHref } from "@/lib/support";
import type { SupportAlert } from "@/lib/support-alerts";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || SITE).replace(/\/+$/, "");

/** Where a ticket opens in the app. */
export function ticketAppUrl(ticketId: string): string {
  return `${APP_URL}${supportHref("chat", { ticket: ticketId })}`;
}

async function send(
  to: string | string[],
  subject: string,
  html: string,
): Promise<void> {
  const sendbyte = getSendByteClient();
  if (!sendbyte || to.length === 0) return;
  try {
    await sendbyte.emails.send({
      from: DEFAULT_SENDBYTE_FROM,
      to,
      subject,
      html,
    });
  } catch (err) {
    const detail =
      err instanceof SendByteError ? `[${err.code}] ${err.message}` : err;
    console.error("[support-emails] Send failed:", detail);
  }
}

interface TicketMail {
  to: string;
  firstName: string | null;
  ticketId: string;
  ref: string;
  subject: string;
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export function sendDelayEmail(mail: TicketMail): Promise<void> {
  return send(
    mail.to,
    `An update on your request: ${mail.subject}`,
    renderEmail({
      audience: "customer",
      preheader: "It's now a priority for the team. Here's where it stands.",
      title: "This is taking longer than we said",
      greeting: mail.firstName ? `Hi ${mail.firstName},` : "Hi,",
      paragraphs: [
        "We're sorry. Your request is taking longer than we promised.",
        "It's now a priority for the team, and we'll update you in the app as soon as we have news. You don't need to do anything.",
      ],
      details: [
        { label: "Your request", value: mail.subject },
        { label: "Reference", value: mail.ref },
      ],
      cta: { label: "View conversation", href: ticketAppUrl(mail.ticketId) },
      ref: mail.ref,
    }),
  );
}

/** The dashboard's admins, parsed the way the dashboard parses them. */
function teamRecipients(): string[] {
  const admins = environment.ADMIN_EMAILS.split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return admins.length > 0 ? admins : [SUPPORT_EMAIL];
}

/** Team-facing: the same alert the chat gets, as one email to every admin unless `to` narrows it. */
export function sendTeamAlertEmail(
  alert: SupportAlert,
  to: string[] = teamRecipients(),
): Promise<void> {
  // Subjects can't hold line breaks; the email provider rejects them.
  const about = alert.quote
    ? ` — "${clip(alert.quote.text.replace(/\s+/g, " ").trim(), 60)}"`
    : "";
  return send(
    to,
    `[Support]${alert.high ? " High priority ·" : ""} ${alert.event} ${alert.ref}${about}`,
    renderEmail({
      audience: "team",
      preheader: `${alert.headline}. ${alert.lead}`,
      pills: [
        { label: alert.event, tone: alert.tone },
        ...(alert.high
          ? [{ label: "High priority", tone: "urgent" as const }]
          : []),
      ],
      title: alert.headline,
      paragraphs: [alert.lead],
      quote: alert.quote,
      details: [{ label: "Reference", value: alert.ref }, ...alert.fields],
      note: alert.summary
        ? { label: "What the assistant gathered", text: alert.summary }
        : undefined,
      cta: alert.link
        ? { label: "Open in dashboard", href: alert.link }
        : undefined,
      ref: alert.ref,
    }),
  );
}
