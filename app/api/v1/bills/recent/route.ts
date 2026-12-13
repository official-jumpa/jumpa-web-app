import { type NextRequest, NextResponse } from "next/server";
import { getRecentBillRecipients } from "@/lib/functions/billsFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import type { BillKind } from "@/models/BillPayment";

const VALID_KINDS = new Set<BillKind>(["AIRTIME", "DATA"]);

/**
 * GET /api/v1/bills/recent?kind=AIRTIME|DATA
 * Returns the authenticated user's last 5 unique successful recipients for the given bill kind.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "low", action: "recent_bill_numbers" },
    });
    if (!auth.ok) return auth.response;

    const rawKind = (req.nextUrl.searchParams.get("kind") || "").toUpperCase();
    if (!VALID_KINDS.has(rawKind as BillKind)) {
      return NextResponse.json(
        { success: false, error: "Invalid kind. Expected AIRTIME or DATA." },
        { status: 400 },
      );
    }

    const recipients = await getRecentBillRecipients(
      auth.userId,
      rawKind as BillKind,
      5,
    );

    return NextResponse.json(
      { success: true, recipients },
      { status: 200 },
    );
  } catch (err) {
    console.error(
      `[Bills Recent] Error: ${formatOneLineError(err)}`,
    );
    return NextResponse.json(
      { success: false, error: "Unable to load recent phone numbers." },
      { status: 500 },
    );
  }
}
