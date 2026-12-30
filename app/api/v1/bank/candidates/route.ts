import { type NextRequest, NextResponse } from "next/server";
import { resolveBankCandidates } from "@/lib/bank-candidates";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import { accountNumberQuerySchema } from "@/lib/validations/bank.validation";
import { formatZodError } from "@/lib/validations/validation-helper";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/v1/bank/candidates?accountNumber=...
 * Which of the common banks hold a scanned account number, and under what name.
 */
export async function GET(req: NextRequest) {
  try {
    // Each call fans out to several name enquiries, so it is limited harder than /bank.
    const auth = await requireActiveUser({
      rateLimit: { tier: "high", action: "bank_candidates" },
    });
    if (!auth.ok) return auth.response;

    const validation = accountNumberQuerySchema.safeParse({
      accountNumber: req.nextUrl.searchParams.get("accountNumber") || "",
    });
    if (!validation.success) {
      return NextResponse.json(formatZodError(validation.error), {
        status: 400,
      });
    }

    const accounts = await resolveBankCandidates(validation.data.accountNumber);
    return NextResponse.json({ success: true, accounts });
  } catch (err) {
    console.error(`[Bank] Candidate lookup failed: ${formatOneLineError(err)}`);
    return NextResponse.json(
      { error: "Unable to look up this account number. Please try again." },
      { status: 502 },
    );
  }
}
