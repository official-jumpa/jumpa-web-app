import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { environment } from "@/lib/environment";
import { verifyWalletPin } from "@/lib/execution/verify-pin";
import {
  PayoutUnconfirmedError,
  withdrawAellaNgnFiat,
} from "@/lib/functions/aellaFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { getOnrampMinNaira } from "@/lib/functions/onrampFunctions";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import { createTransactionRecord } from "@/lib/functions/transactionFunctions";
import { isLimitError } from "@/lib/functions/transactionLimitFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import { onrampMinMessage } from "@/lib/naira-deposit";
import {
  calculateNgnWithdrawalFee,
  NGN_WITHDRAWALS_PAUSED_MESSAGE,
} from "@/lib/ngn-account";
import { SwitchService } from "@/lib/switch";
import {
  formatOneLineError,
  isTimeoutError,
} from "@/lib/utils/api-best-practices";
import { switchOnrampSchema } from "@/lib/validations/switch.validation";
import { formatZodError } from "@/lib/validations/validation-helper";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { NgnAccount } from "@/models/NgnAccount";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/exchange/onramp
 * Initiates an onramp deposit order, generating a virtual bank account for the user to fund.
 * Body: { fiatAmount: number, cryptoToken: string, asset: string, walletAddress: string }
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await requireActiveUser({
      rateLimit: { tier: "high", action: "switch_onramp" },
    });
    if (!authResult.ok) return authResult.response;
    const userId = authResult.userId;

    const body = await req.json().catch(() => ({}));
    const validation = switchOnrampSchema.safeParse(body);
    if (!validation.success) {
      const err = formatZodError(validation.error);
      return NextResponse.json(
        { success: false, error: err.error },
        { status: 400 },
      );
    }

    const { fiatAmount, cryptoToken, asset, walletAddress, payFrom, pin } =
      validation.data;

    // Skipped when there's no live rate; Switch still prices the order itself.
    const minFiatAmount = await getOnrampMinNaira(asset);
    if (minFiatAmount && fiatAmount < minFiatAmount) {
      return NextResponse.json(
        { success: false, error: onrampMinMessage(minFiatAmount), minFiatAmount },
        { status: 400 },
      );
    }

    // When paying directly from the user's Aella Naira account, validate pause state,
    // PIN, and balance BEFORE initiating the Switch checkout order.
    let walletAddressToInvalidate: string | undefined;
    let aellaSender:
      | { bankName?: string | null; accountNumber?: string | null }
      | undefined;
    if (payFrom === "aella") {
      if (environment.NGN_WITHDRAWALS_PAUSED) {
        return NextResponse.json(
          {
            success: false,
            code: "WITHDRAWALS_PAUSED",
            error: NGN_WITHDRAWALS_PAUSED_MESSAGE,
          },
          { status: 423 },
        );
      }

      if (!pin) {
        return NextResponse.json(
          { success: false, error: "Wallet PIN is required." },
          { status: 400 },
        );
      }

      const wallet = await findWalletForUser(userId);
      if (!wallet) {
        return NextResponse.json(
          { success: false, error: "User wallet not found." },
          { status: 404 },
        );
      }
      walletAddressToInvalidate = wallet.address;

      const pinCheck = await verifyWalletPin(wallet, pin, { userId });
      if (!pinCheck.ok) {
        return NextResponse.json(
          {
            success: false,
            code: "INVALID_PIN",
            error: pinCheck.error || "Incorrect PIN",
          },
          { status: pinCheck.status || 400 },
        );
      }

      await connectDB();
      const fee = calculateNgnWithdrawalFee(fiatAmount);
      const totalRequired = fiatAmount + fee;
      const ngnAccount = await NgnAccount.findOne({
        userId,
        status: "active",
        provider: "aella",
      }).lean<{
        balance?: number;
        bankName?: string | null;
        accountNumber?: string | null;
      }>();

      if (!ngnAccount || Number(ngnAccount.balance ?? 0) < totalRequired) {
        return NextResponse.json(
          {
            success: false,
            code: "INSUFFICIENT_NGN_BALANCE",
            error: `Insufficient Naira balance. You need ₦${totalRequired.toLocaleString("en-NG")} (includes ₦${fee.toLocaleString("en-NG")} transfer fee).`,
          },
          { status: 400 },
        );
      }

      aellaSender = {
        bankName: ngnAccount.bankName,
        accountNumber: ngnAccount.accountNumber,
      };
    }

    const result = await SwitchService.initiateOnRamp(
      fiatAmount,
      asset,
      walletAddress,
    );

    if (!result.success || !result.data) {
      console.error(
        `Onramp Error: ${formatOneLineError(result.message)}`,
      );
      return NextResponse.json(
        {
          success: false,
          error: result.message || "Failed to initiate deposit",
        },
        { status: result.status || 400 },
      );
    }

    const { deposit, reference, destination } = result.data;
    const tokenName =
      cryptoToken || asset.split(":")[1]?.toUpperCase() || "USDC";

    // Record in Transaction ledger tied to authenticated user
    try {
      await createTransactionRecord(
        {
          userId,
          type: "ONRAMP",
          status: "PENDING",
          chain: (asset.split(":")[0] || "base") as any,
          network: "mainnet",
          fromAddress: "SWITCH_NGN_BANK",
          toAddress: walletAddress,
          amount: String(destination.amount),
          token: tokenName,
          txHash: reference,
          ...(aellaSender
            ? {
                bankDetails: {
                  senderName: "Jumpa Naira Account",
                  senderBank: aellaSender.bankName ?? undefined,
                  senderAccountNumber: aellaSender.accountNumber ?? undefined,
                },
              }
            : {}),
          rampDetails: {
            provider: "switch",
            fiatCurrency: "NGN",
            fiatAmount,
            reference,
          },
          executedAt: new Date(),
        },
        { audit: await captureRequestAuditContext({ req }) },
      );

      logUserActivity({
        userId,
        action: "ONRAMP_INITIATED",
        details: {
          reference,
          fiatAmount,
          fiatCurrency: "NGN",
          cryptoAmount: destination.amount,
          cryptoToken: tokenName,
        },
        req,
      }).catch((e) =>
        console.warn(
          `Error: ${formatOneLineError(e)}`,
        ),
      );

      createNotification({
        userId,
        tab: "transactions",
        type: "ONRAMP_INITIATED",
        title: "Deposit Initiated",
        body: `Initiated deposit of ₦${fiatAmount.toLocaleString()} for ${destination.amount} ${tokenName}`,
        metadata: {
          reference,
          fiatAmount,
          cryptoAmount: destination.amount,
          token: tokenName,
        },
        link: "/transactions",
      }).catch((e) =>
        console.warn(
          `Error: ${formatOneLineError(e)}`,
        ),
      );
    } catch (dbErr: any) {
      console.warn(
        `Error: ${formatOneLineError(dbErr)}`,
      );
    }

    let aellaPayout:
      | { reference: string; fee: number; totalDebited: number }
      | undefined;

    if (payFrom === "aella") {
      try {
        const payout = await withdrawAellaNgnFiat({
          userId,
          amount: fiatAmount,
          accountNumber: deposit.account_number,
          bankName: deposit.bank_name,
          bankCode: deposit.bank_code,
          accountName: deposit.account_name,
          narration: `Jumpa ${tokenName} conversion ${reference}`,
        });
        aellaPayout = {
          reference: payout.reference,
          fee: payout.fee,
          totalDebited: payout.totalDebited,
        };
        invalidateBalanceCache(userId);
        if (walletAddressToInvalidate) {
          invalidateBalanceCache(walletAddressToInvalidate);
        }
      } catch (payoutErr: any) {
        if (payoutErr instanceof PayoutUnconfirmedError) {
          return NextResponse.json(
            {
              success: false,
              error:
                "Your Naira transfer is taking longer than usual and is still processing. Check your transactions before trying again.",
            },
            { status: 424 },
          );
        }
        if (isLimitError(payoutErr)) {
          return NextResponse.json(
            { success: false, error: payoutErr.message },
            { status: 400 },
          );
        }
        return NextResponse.json(
          {
            success: false,
            error:
              payoutErr instanceof Error && payoutErr.message.length < 140
                ? payoutErr.message
                : "Could not complete transfer from your Naira account. Please try again.",
          },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({
      success: true,
      reference,
      paidFromAella: payFrom === "aella",
      fee: aellaPayout?.fee ?? 0,
      totalDebited: aellaPayout?.totalDebited ?? fiatAmount,
      bankName: deposit.bank_name,
      bankCode: deposit.bank_code,
      accountName: deposit.account_name,
      accountNumber: deposit.account_number,
      notes: deposit.note,
      cryptoAmount: destination.amount,
      cryptoCurrency: destination.currency,
      fiatAmount,
      fiatCurrency: "NGN",
    });
  } catch (err: any) {
    const isTimeout = isTimeoutError(err);
    console.error(
      `Error: ${formatOneLineError(err)}`,
    );

    return NextResponse.json(
      {
        success: false,
        error: isTimeout
          ? "The deposit service request timed out. Please try again."
          : "Unable to initiate deposit at this time. Please try again later.",
      },
      { status: isTimeout ? 504 : 502 },
    );
  }
}
