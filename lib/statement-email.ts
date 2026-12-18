/** The email that carries an account statement: a short message with the PDF attached. */

import type { SendEmailRequest } from "@sendbyte/node";
import { renderEmail } from "@/lib/email-layout";
import {
  DEFAULT_SENDBYTE_FROM,
  getSendByteClient,
  SendByteError,
} from "@/lib/sendbyte";
import { STATEMENT_KINDS, statementFileName } from "@/lib/statements";
import { SUPPORT_EMAIL } from "@/lib/support";

export interface StatementMail {
  to: string;
  /** The account holder's full name; the greeting uses the first word. */
  name: string;
  statementId: string;
  kind: "all" | "crypto" | "fiat";
  /** Both as the statement prints them, e.g. "18 Nov 2026". */
  period: { from: string; to: string };
  generatedAt: string;
}

/** The request the email provider gets; built apart from the send so it can be checked without sending. */
export function buildStatementEmail(
  mail: StatementMail,
  pdf: Buffer,
): SendEmailRequest {
  const period = `${mail.period.from} - ${mail.period.to}`;
  const filename = statementFileName(mail.statementId);
  const firstName = mail.name.trim().split(/\s+/)[0];

  return {
    from: DEFAULT_SENDBYTE_FROM,
    to: mail.to,
    subject: `Your Jumpa account statement: ${period}`,
    html: renderEmail({
      audience: "customer",
      preheader: `Your statement for ${period} is attached as a PDF.`,
      title: "Your account statement is ready",
      greeting: firstName ? `Hi ${firstName},` : "Hi,",
      paragraphs: [
        "The account statement you asked for is attached to this email as a PDF. Open the attachment to view it, or download it to keep or share.",
      ],
      details: [
        { label: "Statement", value: STATEMENT_KINDS[mail.kind].label },
        { label: "Period", value: period },
        { label: "Generated", value: mail.generatedAt },
      ],
      note: {
        label: "Didn't ask for this?",
        text: `Change your transaction PIN in the app, then write to ${SUPPORT_EMAIL}.`,
      },
      ref: mail.statementId,
    }),
    attachments: [
      {
        filename,
        content: pdf.toString("base64"),
        content_type: "application/pdf",
      },
    ],
    // A retried request must not land in the inbox twice.
    idempotency_key: mail.statementId,
  };
}

export async function sendStatementEmail(
  mail: StatementMail,
  pdf: Buffer,
): Promise<{ success: boolean; error?: string }> {
  const sendbyte = getSendByteClient();
  if (!sendbyte) {
    console.warn(
      `[statement-email] SENDBYTE_API_KEY missing: ${mail.statementId} not sent`,
    );
    return { success: false, error: "Email is not configured" };
  }

  try {
    const res = await sendbyte.emails.send(buildStatementEmail(mail, pdf));
    console.log(`[statement-email] ${mail.statementId} sent (ID: ${res.id})`);
    return { success: true };
  } catch (err) {
    const detail =
      err instanceof SendByteError ? `[${err.code}] ${err.message}` : err;
    console.error(`[statement-email] ${mail.statementId} failed:`, detail);
    return { success: false, error: "Send failed" };
  }
}
