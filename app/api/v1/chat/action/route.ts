import { type NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { generateId } from "@/lib/schema-ids";
import {
  chatActionQuerySchema,
  confirmChatActionSchema,
  cancelChatActionSchema,
} from "@/lib/validations/chat.validation";
import { formatZodError } from "@/lib/validations/validation-helper";
import { type IChatMessage } from "@/models/ChatLog";
import {
  getChatLogById,
  cancelPendingChatMessage,
  claimChatTransaction,
  releaseChatTransaction,
} from "@/lib/functions/chatFunctions";
import { ALREADY_SUBMITTED, isAwaitingConfirmation } from "@/lib/chat";
import { AGENT_REPLIES_TEXT } from "@/lib/i18n/agent-replies";
import { findWalletForUser } from "@/lib/functions/walletFunctions";
import { verifyWalletPin } from "@/lib/execution/verify-pin";
import { logUserActivity, isExistingSavedBeneficiary } from "@/lib/functions/userFunctions";
import { getActiveAellaNgnAccount } from "@/lib/functions/aellaFunctions";
import { invalidateBalanceCache } from "@/lib/wallet-balances";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import {
  executeChatSwap,
  executeChatBridge,
  executeChatSavings,
  executeChatTransfer,
  executeChatOfframp,
  executeChatAellaOnramp,
  type ChatExecutionResult,
} from "@/lib/services/chat-execution";

/**
 * POST /api/v1/chat/action?action=confirm|cancel
 *
 * Unified endpoint for chat transaction lifecycle actions:
 * - action=cancel: Cancels a pending proposed action card.
 * - action=confirm: Verifies wallet PIN and executes the proposed DEX swap,
 *                   bridge, savings, transfer, or offramp transaction.
 */
export async function POST(req: NextRequest) {
  const startTime = Date.now();
  const searchParams = req.nextUrl.searchParams;
  const actionQueryValidation = chatActionQuerySchema.safeParse({
    action: searchParams.get("action") || undefined,
  });

  if (!actionQueryValidation.success) {
    return NextResponse.json(formatZodError(actionQueryValidation.error), {
      status: 400,
    });
  }

  const { action } = actionQueryValidation.data;

  // 1. CANCEL ACTION
  if (action === "cancel") {
    try {
      const auth = await requireActiveUser({
        rateLimit: { tier: "medium", action: "chat_cancel" },
      });
      if (!auth.ok) return auth.response;

      const body = await req.json().catch(() => ({}));
      const validation = cancelChatActionSchema.safeParse(body);
      if (!validation.success) {
        return NextResponse.json(formatZodError(validation.error), {
          status: 400,
        });
      }

      const { sessionId, messageId, locale } = validation.data;
      const result = await cancelPendingChatMessage({
        sessionId,
        userId: auth.userId,
        messageId,
        locale,
      });

      if (!result.success) {
        const status = result.error?.includes("not found") ? 404 : 400;
        return NextResponse.json({ error: result.error }, { status });
      }

      logUserActivity({
        userId: auth.userId,
        action: "CHAT_TRANSACTION_CANCELLED",
        details: {
          sessionId,
          messageId: result.cancelledMessageId,
        },
        req,
      }).catch(() => {});

      console.log(`[Chat] Action cancelled: message ${result.cancelledMessageId || "latest"} in session ${sessionId}`);

      return NextResponse.json({
        success: true,
        data: {
          cancelledMessageId: result.cancelledMessageId,
          assistantMessage: result.assistantMessage,
        },
      });
    } catch (err: any) {
      console.error(`[Chat] Action cancel error: ${formatOneLineError(err)}`);
      return NextResponse.json(
        { error: err?.message || "Failed to cancel action" },
        { status: 500 },
      );
    }
  }

  // 2. CONFIRM ACTION
  try {
    const auth = await requireActiveUser({
      rateLimit: { tier: "high", action: "chat_confirm" },
    });
    if (!auth.ok) return auth.response;
    const session = auth.session;
    const userId = session.user.id;

    const body = await req.json().catch(() => ({}));
    const validation = confirmChatActionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(formatZodError(validation.error), {
        status: 400,
      });
    }

    const { sessionId, messageId, pin, updatedCardData, updatedParams, locale } =
      validation.data;
    const text = AGENT_REPLIES_TEXT[locale];

    const wallet = await findWalletForUser(userId);
    if (!wallet) {
      return NextResponse.json({ error: "Wallet not found" }, { status: 404 });
    }

    const pinResult = await verifyWalletPin(wallet, pin, { userId, sessionId });
    if (!pinResult.ok) {
      return NextResponse.json(
        { error: pinResult.error },
        { status: pinResult.status },
      );
    }

    const chatLog = await getChatLogById(sessionId, userId);
    if (!chatLog) {
      return NextResponse.json(
        { error: "Chat session not found" },
        { status: 404 },
      );
    }

    // Find the target action message (always pick the latest pending if messageId not provided)
    const targetMsg = messageId
      ? chatLog.messages.find((m: IChatMessage) => m.id === messageId)
      : [...chatLog.messages].reverse().find(isAwaitingConfirmation);

    // A card runs once: it must still be awaiting its PIN, and the claim is a single write so a parallel confirm loses.
    if (
      !targetMsg ||
      !isAwaitingConfirmation(targetMsg) ||
      !(await claimChatTransaction({
        sessionId,
        userId,
        messageId: targetMsg.id,
      }))
    ) {
      console.warn(
        `[Chat] Refused confirm: message ${messageId || "latest"} in session ${sessionId} is not awaiting confirmation`,
      );
      return NextResponse.json({ error: ALREADY_SUBMITTED }, { status: 409 });
    }

    targetMsg.status = "confirmed";
    if (updatedCardData) {
      targetMsg.cardData = { ...targetMsg.cardData, ...updatedCardData };
    }
    if (updatedParams) {
      targetMsg.transactionParams = {
        ...targetMsg.transactionParams,
        ...updatedParams,
      };
    }

    // Mark all other older pending transactions as cancelled/superseded
    for (const m of chatLog.messages) {
      if (m.isTransaction && m.status === "pending" && m.id !== targetMsg.id) {
        m.status = "cancelled";
      }
    }

    const cardType = targetMsg?.cardType || "quote";
    const effectiveCardData = updatedCardData || targetMsg?.cardData || {};
    const txParams = targetMsg?.transactionParams || {};

    // User authorization message
    const userAuthMsg: IChatMessage = {
      id: generateId("msg"),
      role: "user",
      content:
        cardType === "quote"
          ? text.approved.swap
          : cardType === "bridge"
            ? text.approved.bridge
            : txParams?.type === "savings_create"
              ? text.approved.savingsCreate
              : txParams?.type === "savings_deposit"
                ? text.approved.savingsDeposit
                : txParams?.type === "savings_withdraw"
                  ? text.approved.savingsWithdraw
                  : cardType === "offramp"
                    ? text.approved.withdrawal
                    : txParams?.type === "onramp_aella" ||
                        txParams?.type === "onramp_aella_custom"
                      ? text.approved.nairaConversion
                      : text.approved.transfer,
      timestamp: new Date(),
    };

    // Execute transaction via modular chat execution service
    let executionResult: ChatExecutionResult;

    if (cardType === "quote") {
      executionResult = await executeChatSwap({
        wallet,
        pin,
        effectiveCardData,
        txParams,
        userId,
        sessionId,
        messageId: targetMsg?.id,
        req,
        locale,
      });
    } else if (cardType === "bridge") {
      executionResult = await executeChatBridge({
        wallet,
        pin,
        effectiveCardData,
        txParams,
        userId,
        req,
        locale,
      });
    } else if (txParams?.type?.startsWith("savings_")) {
      executionResult = await executeChatSavings({
        type: txParams.type as
          | "savings_create"
          | "savings_deposit"
          | "savings_withdraw",
        wallet,
        pin,
        txParams,
        userId,
        locale,
      });
    } else if (
      txParams?.type === "onramp_aella" ||
      txParams?.type === "onramp_aella_custom"
    ) {
      executionResult = await executeChatAellaOnramp({
        wallet,
        txParams,
        userId,
        sessionId,
        messageId: targetMsg?.id,
        req,
        locale,
      });
    } else if (cardType === "offramp") {
      executionResult = await executeChatOfframp({
        wallet,
        pin,
        effectiveCardData,
        txParams,
        userId,
        req,
        locale,
      });
    } else {
      // Default to transfer (Stellar, EVM, Solana)
      executionResult = await executeChatTransfer({
        wallet,
        pin,
        txParams,
        userId,
        sessionId,
        messageId: targetMsg?.id,
        req,
        locale,
      });
    }

    if (!executionResult.ok) {
      if (!executionResult.consumed) {
        await releaseChatTransaction({
          sessionId,
          userId,
          messageId: targetMsg.id,
        }).catch((releaseErr) =>
          console.warn(
            `[Chat] Could not reopen message ${targetMsg.id}: ${formatOneLineError(releaseErr)}`,
          ),
        );
      }
      return NextResponse.json(
        { error: executionResult.error },
        { status: executionResult.status || 400 },
      );
    }

    const elapsedSeconds = ((Date.now() - startTime) / 1000).toFixed(1);

    // Assistant receipt message
    const defaultReceiptContent =
      cardType === "quote"
        ? text.done.swap
        : cardType === "bridge"
          ? text.done.bridgeIn(elapsedSeconds)
          : txParams?.type === "savings_create"
            ? text.done.savingsCreate
            : txParams?.type === "savings_deposit"
              ? text.done.savingsDeposit
              : txParams?.type === "savings_withdraw"
                ? text.done.savingsWithdraw
                : cardType === "offramp"
                  ? text.done.withdrawal(
                      effectiveCardData?.bankName ||
                        txParams?.bankName ||
                        text.done.bankFallback,
                    )
                  : text.done.transfer;

    // Check if recipient is already a saved beneficiary; if not, ask the user if they'd like to save it
    let beneficiaryPrompt = "";
    if (cardType === "offramp") {
      const accountNumber =
        effectiveCardData?.accountNumber || txParams?.accountNumber || "";
      const bankLabel =
        effectiveCardData?.bankName || txParams?.bankName || "";
      const activeAella = await getActiveAellaNgnAccount(userId).catch(
        () => null,
      );
      const isOwnJumpaNairaAccount =
        bankLabel.toLowerCase() === "jumpa naira account" ||
        Boolean(
          activeAella?.accountNumber &&
            accountNumber &&
            activeAella.accountNumber === accountNumber,
        );

      if (!isOwnJumpaNairaAccount && accountNumber) {
        const isSaved = await isExistingSavedBeneficiary(
          userId,
          "bank",
          accountNumber,
        );
        if (!isSaved) {
          const displayName =
            effectiveCardData?.accountName ||
            txParams?.holderName ||
            txParams?.accountName ||
            effectiveCardData?.bankName ||
            text.saveBeneficiary.bankFallback;
          beneficiaryPrompt = `\n\n${text.saveBeneficiary.bank(displayName)}`;
        }
      }
    } else if (cardType === "transfer") {
      const recipient = String(txParams?.recipient || "").trim();
      const isSaved = await isExistingSavedBeneficiary(userId, "wallet", recipient);
      if (!isSaved && recipient) {
        const shortAddr =
          recipient.length > 10
            ? `${recipient.slice(0, 4)}...${recipient.slice(-4)}`
            : recipient;
        beneficiaryPrompt = `\n\n${text.saveBeneficiary.wallet(shortAddr)}`;
      }
    }

    const receiptMsg: IChatMessage = {
      id: generateId("msg"),
      role: "assistant",
      content:
        (executionResult.assistantSummary || defaultReceiptContent) +
        beneficiaryPrompt,
      isTransaction: true,
      cardType: "receipt",
      // A receipt is never confirmable; a withdrawal's "Processing" lives in its cardData.
      status: "confirmed",
      cardData: executionResult.receiptCardData,
      timestamp: new Date(),
    };

    chatLog.messages.push(userAuthMsg);
    chatLog.messages.push(receiptMsg);

    await chatLog.save();

    // Invalidate server balance caches so fresh balances are returned immediately
    invalidateBalanceCache(userId);
    if (wallet?.address) {
      invalidateBalanceCache(wallet.address);
    }

    logUserActivity({
      userId,
      action: "CHAT_TRANSACTION_CONFIRMED",
      details: {
        sessionId,
        messageId: targetMsg?.id,
        cardType,
        txType: txParams?.type,
        txHash: executionResult.txHash,
      },
      req,
    }).catch(() => {});

    console.log(`[Chat] Action confirmed: type=${cardType} tx=${executionResult.txHash || "n/a"} (${elapsedSeconds}s)`);

    return NextResponse.json({
      success: true,
      data: {
        userAuthMsg,
        receiptMsg,
        messages: chatLog.messages.slice(-12),
      },
    });
  } catch (err: any) {
    console.error(`[Chat] Action confirm error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      { error: "Failed to confirm transaction" },
      { status: 500 },
    );
  }
}
