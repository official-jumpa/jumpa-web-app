import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { SwitchService } from "@/lib/switch";
import { resolveBankCode } from "@/lib/NigerianBanks";
import { findPaystackBank, validateAccountNumber } from "@/lib/paystack";
import { captureRequestAuditContext } from "@/lib/audit/request-context";
import {
  createTransactionRecord,
  describeCashOutsInFlight,
  findCashOutsAtLimit,
  updateTransactionRecord,
} from "@/lib/functions/transactionFunctions";
import { switchOfframpSchema } from "@/lib/validations/switch.validation";
import { formatZodError } from "@/lib/validations/validation-helper";
import {
  logUserActivity,
  trackRecent,
} from "@/lib/functions/userFunctions";
import { createNotification } from "@/lib/functions/notificationFunctions";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import { verifyWalletPin } from "@/lib/execution/verify-pin";
import { decryptMnemonic } from "@/lib/crypto";
import {
  describeOfframpShortfall,
  executeOfframpTransfer,
  getOfframpAllowance,
  type OfframpAllowance,
  offrampSenderAddress,
} from "@/lib/chains/offramp-transfer";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { environment } from "@/lib/environment";
import {
  formatOneLineError,
  isTimeoutError,
} from "@/lib/utils/api-best-practices";
import {
  assertDailyTransactionLimit,
  convertToUsd,
  isLimitError,
} from "@/lib/functions/transactionLimitFunctions";
import { isAellaBank } from "@/lib/functions/aellaFunctions";

export const dynamic = "force-dynamic";

/** Vercy replaces 502/504 replies with its own HTML page, so a failed provider answers 424. */
const PROVIDER_FAILED = 424;

/**
 * POST /api/v1/exchange/offramp
 * Initiates offramp, and if PIN is provided, executes the automated on-chain transfer
 * to the settlement address, saves the beneficiary, and confirms payment.
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await requireActiveUser({
      rateLimit: { tier: "high", action: "switch_offramp" },
    });
    if (!authResult.ok) return authResult.response;
    const userId = authResult.userId;

    const body = await req.json().catch(() => ({}));
    const validation = switchOfframpSchema.safeParse(body);
    if (!validation.success) {
      const err = formatZodError(validation.error);
      return NextResponse.json(
        { success: false, error: err.error },
        { status: 400 },
      );
    }

    const {
      cryptoAmount,
      fiatAmount,
      cryptoToken,
      asset: rawAsset,
      holderName,
      accountNumber,
      bankName,
      pin,
    } = validation.data;

    let asset = (rawAsset || "").trim();
    if (asset.toLowerCase().startsWith("eth:")) {
      asset = `ethereum:${asset.slice(4)}`;
    }

    const isStellar = asset.toLowerCase().includes("stellar");
    let bankMatch: { name: string; code: string };
    let offrampResult: {
      deposit: any;
      reference: string;
      destination: any;
      rate: number;
      provider: string;
    };

    // If PIN is provided, verify it before initiating the transaction
    let phrase: string | undefined;
    let wallet: any;
    // Balance and fee (one RPC round trip), started early to overlap the checks below.
    let allowanceRead: Promise<OfframpAllowance | null> = Promise.resolve(null);
    if (pin) {
      wallet = await findWalletForUser(userId);

      if (!wallet) {
        return NextResponse.json(
          { success: false, error: "Wallet not found" },
          { status: 404 },
        );
      }

      allowanceRead = getOfframpAllowance(
        asset,
        offrampSenderAddress(asset, wallet),
        userId,
      ).catch((allowanceErr) => {
        // The transfer re-checks balances, so a failed read here is not fatal.
        console.warn(
          `[Offramp] Allowance check skipped: ${formatOneLineError(allowanceErr)}`,
        );
        return null;
      });

      const pinCheck = await verifyWalletPin(wallet, pin, { userId });
      if (!pinCheck.ok) {
        return NextResponse.json(
          { success: false, error: pinCheck.error },
          { status: pinCheck.status },
        );
      }

      try {
        phrase = decryptMnemonic(
          wallet.encryptedMnemonic,
          wallet.iv,
          wallet.salt,
          pin,
        );
      } catch {
        return NextResponse.json(
          { success: false, error: "Failed to verify wallet credentials" },
          { status: 401 },
        );
      }
    }

    // Enforce security transaction limits (discreetly)
    const tokenName =
      cryptoToken || asset.split(":")[1]?.toUpperCase() || "USDC";
    const outboundAmount = cryptoAmount || fiatAmount || 0;
    const outboundCurrency = cryptoAmount ? tokenName : "NGN";

    try {
      await assertDailyTransactionLimit({
        userId,
        amount: outboundAmount,
        tokenOrCurrency: outboundCurrency,
      });
    } catch (limitErr: any) {
      if (isLimitError(limitErr)) {
        return NextResponse.json(
          { success: false, error: limitErr.message },
          { status: 400 },
        );
      }
      throw limitErr;
    }

    // Refuse before an order and a pending record exist; the transfer itself would fail.
    const allowance = await allowanceRead;
    if (allowance && cryptoAmount > allowance.max) {
      return NextResponse.json(
        { success: false, error: describeOfframpShortfall(allowance) },
        { status: 400 },
      );
    }

    // Sent cash-outs still being paid out hold up the next once they reach the limit
    const inFlight = await findCashOutsAtLimit(userId);
    if (inFlight) {
      return NextResponse.json(
        { success: false, error: describeCashOutsInFlight(inFlight) },
        { status: 409 },
      );
    }

    if (isStellar) {
      const { centiivBanks, findCentiivBank } = await import(
        "@/lib/constants/centiiv-banks"
      );

      let centiivBank =
        findCentiivBank(bankName) ||
        centiivBanks.find(
          (b) =>
            b.name.toLowerCase() === bankName.toLowerCase() ||
            b.code === bankName,
        );

      if (!centiivBank) {
        const paystackBank = findPaystackBank(bankName);
        if (paystackBank) {
          centiivBank =
            findCentiivBank(paystackBank.name) ||
            centiivBanks.find(
              (b) => b.name.toLowerCase() === paystackBank.name.toLowerCase(),
            );
        }
      }

      if (!centiivBank) {
        return NextResponse.json(
          { success: false, error: `Bank "${bankName}" is not supported` },
          { status: 400 },
        );
      }

      let verified = false;
      const paystackBank =
        findPaystackBank(bankName) ||
        (centiivBank ? findPaystackBank(centiivBank.name) : null);
      if (paystackBank) {
        try {
          const accountCheck = await validateAccountNumber(
            accountNumber,
            paystackBank.code,
          );
          if (accountCheck?.status && accountCheck?.data?.account_name) {
            verified = true;
          }
        } catch (err: any) {
          console.warn(
            `[Offramp] Paystack verification failed for ${bankName}: ${formatOneLineError(err)}`,
          );
        }
      }

      if (!verified) {
        try {
          const { aellaBankNameEnquiry } = await import(
            "@/lib/functions/aellaFunctions"
          );
          const aellaRes = await aellaBankNameEnquiry({
            accountNumber,
            bankCode: centiivBank.code,
          });
          if (aellaRes?.accountName) verified = true;
        } catch (aellaErr: any) {
          console.warn(
            `[Offramp] Aella enquiry failed for ${centiivBank.name}: ${formatOneLineError(aellaErr)}`,
          );
        }
      }

      if (!verified) {
        return NextResponse.json(
          {
            success: false,
            error: `Account number "${accountNumber}" could not be verified for ${centiivBank.name}.`,
          },
          { status: 400 },
        );
      }

      bankMatch = { name: centiivBank.name, code: centiivBank.code };

      // Get temporary settlement wallet from Centiiv
      // Note: Centiiv automatically applies the configured Aggregator Fee. We pass full cryptoAmount.
      const { createCentiivOfframp } = await import(
        "@/lib/functions/centiivFunctions"
      );

      try {
        const centiivOrder = await createCentiivOfframp({
          amount: cryptoAmount,
          bankCode: centiivBank.code,
          accountNumber: accountNumber.trim(),
          accountName: holderName.trim(),
          userId,
        });

        offrampResult = {
          provider: "centiiv",
          reference: centiivOrder.id,
          deposit: {
            amount: cryptoAmount,
            totalAmount: cryptoAmount,
            feeAmount: 0,
            address: centiivOrder.temporaryWallet.publicAddress,
            asset: "USDC",
          },
          destination: {
            amount: fiatAmount,
            currency: "NGN",
          },
          rate: (fiatAmount || 0) / cryptoAmount,
        };
      } catch (err: any) {
        console.error(
          `[Offramp] Centiiv Error: ${formatOneLineError(err)}`,
        );
        // Centiiv was too slow to create the order; no USDC has been sent yet
        if (/timed out/i.test(err?.message ?? "")) {
          return NextResponse.json(
            {
              success: false,
              error:
                "Cash-out is slow right now. Nothing left your wallet. Please try again in a few minutes.",
            },
            { status: PROVIDER_FAILED },
          );
        }
        const isOffline =
          err.isProviderOffline ||
          err.provider === "centiiv" ||
          err.message?.toLowerCase().includes("offline") ||
          err.message?.toLowerCase().includes("unreachable") ||
          err.message?.toLowerCase().includes("target provider") ||
          err.message?.toLowerCase().includes("temporarily offline");

        return NextResponse.json(
          {
            success: false,
            error: isOffline
              ? "Stellar bank cash-out is temporarily offline for maintenance. You can bridge your USDC to Solana or Base to withdraw to your bank account immediately."
              : (err?.message || "Transfer initiation could not be completed."),
            isProviderOffline: isOffline || undefined,
            recommendedNetwork: isOffline ? "solana" : undefined,
          },
          { status: 502 },
        );
      }
    } else {
      // Switch Logic for EVM, Solana, Tron
      const paystackBank = findPaystackBank(bankName);
      if (!paystackBank) {
        return NextResponse.json(
          { success: false, error: `Bank "${bankName}" is not supported` },
          { status: 400 },
        );
      }

      const isAccountValid = await validateAccountNumber(
        accountNumber,
        paystackBank.code,
      );
      if (!isAccountValid?.status) {
        return NextResponse.json(
          {
            success: false,
            error: `Account number "${accountNumber}" could not be verified for ${paystackBank.name}.`,
          },
          { status: 400 },
        );
      }

      const switchBank =
        resolveBankCode(bankName) || resolveBankCode(paystackBank.name);
      bankMatch = {
        name: switchBank?.name || paystackBank.name,
        code: switchBank?.code || paystackBank.code,
      };

      const recipient = {
        holder_name: holderName.trim(),
        account_number: accountNumber.trim(),
        bank_code: bankMatch.code,
      };

      const result = await SwitchService.initiateOfframp(
        cryptoAmount,
        asset,
        recipient,
      );

      if (!result.success || !result.data) {
        console.error(
          `[Offramp] Switch Error: ${formatOneLineError(result.message)}`,
        );
        return NextResponse.json(
          {
            success: false,
            error: result.message || "Offramp initiation failed",
          },
          { status: result.status || 400 },
        );
      }

      offrampResult = {
        provider: "switch",
        reference: result.data.reference,
        deposit: result.data.deposit,
        destination: result.data.destination,
        rate: result.data.rate,
      };
    }

    const { deposit, reference, destination } = offrampResult;

    // Record in Transaction ledger
    const rawChain = (asset.split(":")[0] || "base").toLowerCase();
    const txChain = rawChain === "ethereum" ? "eth" : rawChain;
    const userFromAddr =
      txChain === "solana"
        ? wallet?.addresses?.sol || ""
        : txChain === "stellar"
          ? wallet?.addresses?.xlm || wallet?.address || ""
          : txChain === "tron"
            ? wallet?.addresses?.trx || ""
            : wallet?.addresses?.eth ||
              wallet?.addresses?.base ||
              wallet?.address ||
              "";

    let txRecord: any;
    try {
      txRecord = await createTransactionRecord(
        {
          userId,
          type: "OFFRAMP",
          status: "PENDING",
          chain: txChain as any,
          network: "mainnet",
          fromAddress: userFromAddr || "USER_WALLET",
          toAddress: `${bankMatch.name} / ${accountNumber}`,
          amount: String(deposit.totalAmount || cryptoAmount),
          amountInUsd: await convertToUsd(deposit.totalAmount || cryptoAmount, tokenName),
          feePaid: deposit.feeAmount ? String(deposit.feeAmount) : "0",
          token: tokenName,
          txHash: reference,
          rampDetails: {
            provider: (offrampResult.provider || "switch") as
              | "centiiv"
              | "switch",
            fiatCurrency: "NGN",
            fiatAmount: destination?.amount || fiatAmount || 0,
            reference,
          },
          executedAt: new Date(),
        },
        { audit: await captureRequestAuditContext({ req }) },
      );

      logUserActivity({
        userId,
        action: "OFFRAMP_INITIATED",
        details: {
          reference,
          fiatAmount: destination?.amount || fiatAmount || 0,
          fiatCurrency: destination?.currency || "NGN",
          cryptoAmount,
          cryptoToken: tokenName,
          bankName: bankMatch.name,
          accountNumber,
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
        type: "OFFRAMP_INITIATED",
        title: "Withdrawal Requested",
        body: `Requested withdrawal of ₦${destination.amount.toLocaleString()} to ${bankMatch.name} (${accountNumber}).`,
        metadata: {
          reference,
          fiatAmount: destination.amount,
          cryptoAmount,
          token: tokenName,
          bankName: bankMatch.name,
        },
        link: "/transactions",
      }).catch((e) =>
        console.warn(
          `[Offramp] Notification Error: ${formatOneLineError(e)}`,
        ),
      );
    } catch (dbErr: any) {
      console.warn(
        `[Offramp] DB Error: ${formatOneLineError(dbErr)}`,
      );
    }

    // Record recent destination for transfer history
    trackRecent(userId, {
      type: "bank",
      name: holderName.trim(),
      identifier: `${bankMatch.code}:${accountNumber.trim()}`,
      details: {
        accountNumber: accountNumber.trim(),
        bankName: bankMatch.name,
        bankCode: bankMatch.code,
        country: "Nigeria",
        currency: "NGN",
      },
    }).catch((e) =>
      console.warn(
        `[Offramp] trackRecent notice: ${formatOneLineError(e)}`,
      ),
    );

    // If PIN was provided, execute automated on-chain transfer
    if (phrase && deposit.address) {
      const transferResult = await executeOfframpTransfer({
        mnemonic: phrase,
        asset,
        depositAddress: deposit.address,
        amount: deposit.amount,
        feeRecipient: deposit.feeRecipient,
        feeAmount: deposit.feeAmount,
        userId,
      });

      if (!transferResult.success || !transferResult.txHash) {
        console.error(
          `[Offramp] Transfer Error: ${formatOneLineError(transferResult.error)}`,
        );

        let clientError =
          transferResult.error || "Transfer could not be completed.";
        if (
          /hex string|parseexception|rpc|org\.tron|jsonformat|getlogs|timeout|revert|execution reverted/i.test(
            clientError,
          )
        ) {
          clientError =
            "Unable to send transaction. Please try again shortly.";
        }

        return NextResponse.json(
          {
            success: false,
            error: clientError,
          },
          { status: 400 },
        );
      }

      // Confirm payment with Switch asynchronously in the background
      if (offrampResult.provider === "switch") {
        SwitchService.confirmPayment(reference, transferResult.txHash).catch(
          (switchConfirmErr) => {
            console.warn(
              `[Offramp] Switch Error: ${formatOneLineError(switchConfirmErr)}`,
            );
          },
        );
      }

      const isTxPending = transferResult.txStatus === "PENDING";

      if (txRecord?._id) {
        await updateTransactionRecord(txRecord._id, {
          status: "PENDING",
          txHash: transferResult.txHash,
          explorerUrl: transferResult.explorerUrl,
        }).catch(() => {});
      }

      invalidateBalanceCache(userId);
      if (wallet?.address) {
        invalidateBalanceCache(wallet.address);
      }

      return NextResponse.json({
        success: true,
        status: "PENDING",
        reference,
        txHash: transferResult.txHash,
        explorerUrl: transferResult.explorerUrl,
        fiatAmount: destination.amount,
        fiatCurrency: destination.currency,
        cryptoAmount: deposit.totalAmount || cryptoAmount,
        cryptoToken: tokenName,
        resolvedBank: bankMatch.name,
        resolvedBankCode: bankMatch.code,
        accountName: holderName.trim(),
        accountNumber: accountNumber.trim(),
        message:
          "Your transfer has been submitted and is awaiting confirmation. Your withdrawal will be processed shortly.",
      });
    }

    // Fallback if no PIN
    return NextResponse.json({
      success: true,
      reference,
      depositAddress: deposit.address,
      depositAsset: deposit.asset,
      depositAmount: deposit.amount,
      fiatAmount: destination.amount,
      fiatCurrency: destination.currency,
      resolvedBank: bankMatch.name,
      resolvedBankCode: bankMatch.code,
    });
  } catch (err: any) {
    const isTimeout = isTimeoutError(err);
    console.error(
      `[Offramp] Error: ${formatOneLineError(err)}`,
    );

    return NextResponse.json(
      {
        success: false,
        error: isTimeout
          ? "The withdrawal request timed out. Please try again later."
          : "Unable to complete withdrawal at this time. Please try again later.",
      },
      { status: isTimeout ? 504 : 500 },
    );
  }
}
