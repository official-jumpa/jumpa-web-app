import { connectDB } from "@/lib/db";
import { DEFAULT_CHAT_TITLE } from "@/lib/chat";
import { ChatLog, type IChatLog, type IChatMessage } from "@/models/ChatLog";
import { Transaction } from "@/models/Transaction";
import { generateId } from "@/lib/schema-ids";
import { AGENT_REPLIES_TEXT } from "@/lib/i18n/agent-replies";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";

/**
 * Loads or initializes a chat session strictly scoped to the userId.
 */
export async function getOrCreateChatLog(params: {
  userId: string;
  sessionId?: string;
  walletAddress?: string;
}): Promise<any> {
  await connectDB();

  if (params.sessionId) {
    const existing = await ChatLog.findOne({
      _id: params.sessionId,
      userId: params.userId,
    });
    if (existing) return existing;
  }

  const newLog = await ChatLog.create({
    userId: params.userId,
    walletAddress: params.walletAddress || "",
    type: "personal",
    title: DEFAULT_CHAT_TITLE,
    messages: [],
  });

  return newLog;
}

/**
 * Retrieves a chat log by ID for the user.
 */
export async function getChatLogById(
  sessionId: string,
  userId: string,
): Promise<any> {
  await connectDB();
  return ChatLog.findOne({ _id: sessionId, userId });
}

/**
 * Retrieves the most recent chat log for the user.
 */
export async function getLatestChatLog(
  userId: string,
): Promise<any> {
  await connectDB();
  return ChatLog.findOne({ userId }).sort({ updatedAt: -1 });
}


/**
 * Lists summary metadata for recent chat sessions.
 */
export async function listRecentChatSessions(
  userId: string,
  limit = 10,
): Promise<any[]> {
  await connectDB();
  const logs = await ChatLog.find({ userId })
    .sort({ updatedAt: -1 })
    .limit(limit)
    .select("_id title updatedAt messages")
    .lean();

  return logs.map((c: any) => ({
    sessionId: c._id,
    title: c.title || DEFAULT_CHAT_TITLE,
    updatedAt: c.updatedAt,
    messageCount: c.messages?.length || 0,
  }));
}

/**
 * Deletes a chat session permanently.
 */
export async function deleteChatSession(
  sessionId: string,
  userId: string,
): Promise<boolean> {
  await connectDB();
  const res = await ChatLog.deleteOne({ _id: sessionId, userId });
  return res.deletedCount > 0;
}

/**
 * Marks a pending transaction card confirmed in one write, so it can run only once.
 * False when the card is gone or no longer pending: already run, cancelled, or claimed by a parallel confirm.
 */
export async function claimChatTransaction(params: {
  sessionId: string;
  userId: string;
  messageId: string;
}): Promise<boolean> {
  await connectDB();
  const res = await ChatLog.updateOne(
    {
      _id: params.sessionId,
      userId: params.userId,
      messages: { $elemMatch: { id: params.messageId, status: "pending" } },
    },
    { $set: { "messages.$.status": "confirmed" } },
  );
  return res.modifiedCount > 0;
}

/** Hands a claimed card back to pending after a failure that moved no money. */
export async function releaseChatTransaction(params: {
  sessionId: string;
  userId: string;
  messageId: string;
}): Promise<void> {
  await connectDB();
  await ChatLog.updateOne(
    {
      _id: params.sessionId,
      userId: params.userId,
      messages: { $elemMatch: { id: params.messageId, status: "confirmed" } },
    },
    { $set: { "messages.$.status": "pending" } },
  );
}

/**
 * Cancels a pending transaction message inside a chat session.
 */
export async function cancelPendingChatMessage(params: {
  sessionId: string;
  userId: string;
  messageId?: string;
  /** Language of the "cancelled" reply. */
  locale?: Locale;
}): Promise<{
  success: boolean;
  cancelledMessageId?: string;
  assistantMessage?: IChatMessage;
  error?: string;
}> {
  await connectDB();

  const chatLog = await ChatLog.findOne({
    _id: params.sessionId,
    userId: params.userId,
  });

  if (!chatLog) {
    return { success: false, error: "Chat session not found" };
  }

  let targetMsg: IChatMessage | undefined;
  if (params.messageId) {
    targetMsg = chatLog.messages.find(
      (m: IChatMessage) => m.id === params.messageId && m.status === "pending",
    );
  }

  if (!targetMsg) {
    targetMsg = [...chatLog.messages]
      .reverse()
      .find((m: IChatMessage) => m.isTransaction && m.status === "pending");
  }

  if (!targetMsg) {
    return { success: false, error: "No pending transaction found to cancel" };
  }

  targetMsg.status = "cancelled";
  if (targetMsg.cardData) {
    targetMsg.cardData.status = "cancelled";
  }

  const reference =
    targetMsg.cardData?.reference ||
    targetMsg.transactionParams?.reference ||
    targetMsg.id;

  if (reference) {
    await Transaction.updateOne(
      { $or: [{ txHash: reference }, { messageId: targetMsg.id }] },
      { $set: { status: "CANCELLED" } },
    ).catch(() => {});
  }

  const cancelMsg: IChatMessage = {
    id: generateId("msg"),
    role: "assistant",
    content: AGENT_REPLIES_TEXT[params.locale ?? DEFAULT_LOCALE].reply.cancelled,
    timestamp: new Date(),
  };

  chatLog.messages.push(cancelMsg);
  await chatLog.save();

  return {
    success: true,
    cancelledMessageId: targetMsg.id,
    assistantMessage: cancelMsg,
  };
}

/**
 * Updates the messages array for a chat log session.
 * Used when synchronizing settled transaction card statuses.
 */
export async function updateChatLogMessages(
  sessionId: string,
  userId: string,
  messages: any[],
): Promise<boolean> {
  await connectDB();
  const res = await ChatLog.updateOne(
    { _id: sessionId, userId },
    { $set: { messages } },
  );
  return res.matchedCount > 0;
}

/**
 * Updates the title of a chat session.
 * Used when auto-titling or renaming chat sessions.
 */
export async function updateChatLogTitle(
  sessionId: string,
  userId: string,
  title: string,
): Promise<boolean> {
  await connectDB();
  const res = await ChatLog.updateOne(
    { _id: sessionId, userId },
    { $set: { title } },
  );
  return res.matchedCount > 0;
}
