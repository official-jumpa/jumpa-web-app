import { z } from "zod";
import { MAX_ATTACHMENTS } from "@/lib/chat-attachments";
import { DEFAULT_LOCALE, LOCALE_CODES } from "@/lib/i18n/locales";
import { pinSchema } from "./user.validation";

/** The chat's language; anything missing or unknown falls back to the default rather than failing the request. */
const localeField = z.enum(LOCALE_CODES).catch(DEFAULT_LOCALE);

export const chatAttachmentSchema = z.object({
  id: z.string().trim().min(1),
  url: z.string().trim().min(1),
  name: z.string().default("attachment"),
  mime: z.string().default("application/octet-stream"),
  size: z.number().default(0),
});

/**
 * Validation for sending a message (/api/v1/chat/messages)
 */
export const sendMessageSchema = z
  .object({
    sessionId: z.string().trim().optional(),
    message: z.string().trim().default(""),
    attachmentIds: z
      .array(z.string().trim().min(1))
      .max(MAX_ATTACHMENTS)
      .optional(),
    attachments: z
      .array(chatAttachmentSchema)
      .max(MAX_ATTACHMENTS)
      .optional(),
    locale: localeField,
  })
  // A file on its own is a message, so the text is only required without one.
  .refine(
    (body) =>
      body.message.length > 0 ||
      (body.attachments?.length ?? 0) > 0 ||
      (body.attachmentIds?.length ?? 0) > 0,
    { message: "Message content is required", path: ["message"] },
  );

export type SendMessageInput = z.infer<typeof sendMessageSchema>;

/**
 * Validation for confirming a pending chat transaction (/api/v1/chat/action?action=confirm)
 */
export const confirmChatActionSchema = z.object({
  sessionId: z
    .string({
      error: "Session ID is required",
    })
    .trim()
    .min(1, "Session ID is required"),
  messageId: z.string().trim().optional(),
  pin: pinSchema,
  updatedCardData: z.record(z.string(), z.any()).optional(),
  updatedParams: z.record(z.string(), z.any()).optional(),
  locale: localeField,
});

export type ConfirmChatActionInput = z.infer<typeof confirmChatActionSchema>;

export const chatActionQuerySchema = z.object({
  action: z.enum(["confirm", "cancel"], {
    error: "Action must be either 'confirm' or 'cancel'",
  }),
});

export type ChatActionQueryInput = z.infer<typeof chatActionQuerySchema>;

/**
 * Validation for cancelling a pending chat action (/api/v1/chat/action?action=cancel)
 */
export const cancelChatActionSchema = z.object({
  sessionId: z
    .string({
      error: "Session ID is required",
    })
    .trim()
    .min(1, "Session ID is required"),
  messageId: z.string().trim().optional(),
  locale: localeField,
});

export type CancelChatActionInput = z.infer<typeof cancelChatActionSchema>;

/**
 * Validation for chat history queries (/api/v1/chat/history)
 */
export const chatHistoryQuerySchema = z.object({
  sessionId: z.string().trim().optional(),
  latest: z.union([z.string(), z.boolean()]).optional(),
  list: z.union([z.string(), z.boolean()]).optional(),
  all: z.union([z.string(), z.boolean()]).optional(),
});

export type ChatHistoryQueryInput = z.infer<typeof chatHistoryQuerySchema>;

/**
 * Validation for deleting a chat session (DELETE /api/v1/chat/history)
 */
export const deleteChatSessionQuerySchema = z.object({
  sessionId: z
    .string({ error: "sessionId is required" })
    .trim()
    .min(1, "sessionId is required"),
});

export type DeleteChatSessionQueryInput = z.infer<typeof deleteChatSessionQuerySchema>;
