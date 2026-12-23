import { type NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { emailUserStatement } from "@/lib/functions/statementEmailFunctions";
import { statementEmailRequestSchema } from "@/lib/validations/statement.validation";
import { formatZodError } from "@/lib/validations/validation-helper";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/user/statement/email
 *
 * Emails the statement PDF to the signed-in user's own address. The transaction PIN is required.
 */
export async function POST(req: NextRequest) {
  try {
    // Five a minute: each one draws a PDF and sends a real email.
    const authResult = await requireActiveUser({
      rateLimit: { tier: "critical", action: "email_statement" },
    });
    if (!authResult.ok) return authResult.response;

    const body = await req.json().catch(() => ({}));
    const validation = statementEmailRequestSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(formatZodError(validation.error), {
        status: 400,
      });
    }

    const result = await emailUserStatement(authResult.userId, validation.data);
    if (!result.success || !result.data) {
      return NextResponse.json(
        { success: false, error: result.error || "Failed to send statement" },
        { status: result.status || 400 },
      );
    }

    logUserActivity({
      userId: authResult.userId,
      action: "STATEMENT_EMAILED",
      details: {
        from: validation.data.from,
        to: validation.data.to,
        currency: validation.data.currency,
      },
      req,
    }).catch(() => {});

    return NextResponse.json(
      { success: true, ...result.data },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
        },
      },
    );
  } catch (err) {
    console.error("Error emailing statement:", err);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
