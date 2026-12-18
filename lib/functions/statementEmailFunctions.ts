import { generateUserStatement } from "@/lib/functions/statementFunctions";
import { sendStatementEmail } from "@/lib/statement-email";
import { generateStatementPdf } from "@/lib/statement-pdf";
import type { StatementRequestInput } from "@/lib/validations/statement.validation";

export interface EmailedStatement {
  statementId: string;
  /** Where it went: always the account's own address, never one from the request. */
  email: string;
}

/**
 * Builds the statement, draws its PDF and emails it to the account holder.
 * `generateUserStatement` checks the PIN before anything is read.
 */
export async function emailUserStatement(
  userId: string,
  input: StatementRequestInput,
): Promise<{
  success: boolean;
  data?: EmailedStatement;
  error?: string;
  status?: number;
}> {
  const result = await generateUserStatement(userId, input);
  if (!result.success || !result.data) {
    return { success: false, error: result.error, status: result.status };
  }

  const statement = result.data;
  const email = statement.accountHolder.email.trim();
  if (!email) {
    return {
      success: false,
      error: "Your account has no email address to send the statement to.",
      status: 422,
    };
  }

  const pdf = await generateStatementPdf(statement);
  const sent = await sendStatementEmail(
    {
      to: email,
      name: statement.accountHolder.name,
      statementId: statement.statementId,
      kind: statement.currency,
      period: statement.period,
      generatedAt: statement.generatedAt,
    },
    pdf,
  );
  if (!sent.success) {
    return {
      success: false,
      error: "We couldn't email your statement. Please try again in a moment.",
      status: 502,
    };
  }

  return { success: true, data: { statementId: statement.statementId, email } };
}
