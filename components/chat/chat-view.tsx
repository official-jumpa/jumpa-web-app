"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChatBackdrop } from "@/components/chat/chat-backdrop";
import { ChatComposer } from "@/components/chat/chat-composer";
import { ChatDock } from "@/components/chat/chat-dock";
import { ChatHeader, type SessionSummary } from "@/components/chat/chat-header";
import { ChatIntro } from "@/components/chat/chat-intro";
import { ChatLanguageMenu } from "@/components/chat/chat-language-menu";
import { ChatTopFade } from "@/components/chat/chat-top-fade";
import { SuggestionCard } from "@/components/chat/suggestion-card";
import { Transcript } from "@/components/chat/transcript";
import { TypingIndicator } from "@/components/chat/typing-indicator";
import { ChatErrorBoundary } from "@/components/chat/chat-error-boundary";
import { Snowfall } from "@/components/festive/snowfall";
import {
  LocaleProvider,
  useLocale,
  useTranslations,
} from "@/components/i18n/locale-provider";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { ResultSheet } from "@/components/ui/result-sheet";
import {
  type ChatEntry,
  type ChatItem,
  isAwaitingConfirmation,
  type QuoteCard as Quote,
} from "@/lib/chat";
import { answersByCard } from "@/lib/chat-answer";
import { type ChatAttachment, isAudioAttachment } from "@/lib/chat-attachments";
import { errorMessage, type FriendlyError, friendlyError } from "@/lib/errors";
import { invalidateClientBalances } from "@/lib/client-events";
import { CHAT_TEXT } from "@/lib/i18n/chat";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import type { IChatMessage } from "@/models/ChatLog";

/**
 * Transforms database chat messages into visually grouped ChatEntry objects
 * supporting text, quote cards, transfer cards, onramp, offramp, and receipt cards.
 */
function messagesToChatEntries(
  messages: IChatMessage[],
  revealId?: string | null,
): ChatEntry[] {
  if (!Array.isArray(messages)) return [];

  const entries: ChatEntry[] = [];
  const answers = answersByCard(messages);
  let currentGroup: {
    id: string;
    kind: "group";
    role: "user" | "agent";
    items: ChatItem[];
  } | null = null;

  for (const msg of messages) {
    if (!msg) continue;
    const role: "user" | "agent" = msg.role === "assistant" ? "agent" : "user";
    // Set only on a chooser: the reply it got, so its pick survives a reload.
    const answer = msg.id ? answers.get(msg.id) : undefined;

    const items: ChatItem[] = [];

    const hasAudio = msg.attachments?.some((a) =>
      isAudioAttachment(a.mime, a.name),
    );
    const text = msg.content
      ? typeof msg.content === "string"
        ? msg.content
        : String(msg.content)
      : "";

    // Files the user sent, above whatever they said about them.
    if (msg.attachments?.length) {
      items.push({
        kind: "attachments",
        items: msg.attachments,
        transcript: hasAudio ? text : undefined,
      });
    }

    // Text message - only render separate text bubble if it's not a voice note
    if (text && !hasAudio) {
      items.push({
        kind: "text",
        text,
        paragraph:
          text.length > 50 ||
          text.includes("\n") ||
          text.includes("**"),
        // Only the reply that just came back types itself in; loading a session
        // must not replay every message in it.
        reveal: !!revealId && msg.id === revealId,
      });
    }

    // Interactive Card rendering
    if (msg.cardType === "quote" && msg.cardData) {
      const isPending = msg.status === "pending";
      items.push({
        kind: "quote",
        card: msg.cardData as any,
        isEditable: isPending,
      });

      if (isPending) {
        items.push({ kind: "actions" });
      }
    } else if (msg.cardType === "bridge" && msg.cardData) {
      const isPending = msg.status === "pending";
      items.push({ kind: "bridge", card: msg.cardData as any });

      if (isPending) {
        items.push({ kind: "actions" });
      }
    } else if (msg.cardType === "transfer" && msg.cardData) {
      const isPending = msg.status === "pending";
      const transferCard = isPending
        ? (msg.cardData as any)
        : { ...(msg.cardData as any), secondaryAction: undefined };
      items.push({
        kind: "transfer",
        card: transferCard,
      });

      if (isPending) {
        items.push({ kind: "actions" });
      }
    } else if (msg.cardType === "onramp" && msg.cardData) {
      items.push({
        kind: "onramp",
        card: {
          ...msg.cardData,
          status: msg.cardData.status || msg.status || "pending",
        } as any,
      });
    } else if (msg.cardType === "offramp" && msg.cardData) {
      const isPending = msg.status === "pending";
      items.push({
        kind: "offramp",
        card: msg.cardData as any,
      });

      if (isPending) {
        items.push({ kind: "actions" });
      }
    } else if (msg.cardType === "options" && msg.cardData) {
      items.push({ kind: "options", card: msg.cardData as any, answer });
    } else if (msg.cardType === "plans" && msg.cardData) {
      items.push({ kind: "plans", card: msg.cardData as any, answer });
    } else if (msg.cardType === "contacts" && msg.cardData) {
      items.push({ kind: "contacts", card: msg.cardData as any, answer });
    } else if (msg.cardType === "accounts" && msg.cardData) {
      items.push({ kind: "accounts", card: msg.cardData as any, answer });
    } else if (msg.cardType === "sep24" && msg.cardData) {
      items.push({
        kind: "sep24",
        card: msg.cardData as any,
      });
    } else if (msg.cardType === "receipt" && msg.cardData) {
      items.push({
        kind: "receipt",
        card: msg.cardData as any,
      });
    }

    if (currentGroup && currentGroup.role === role) {
      currentGroup.items.push(...items);
    } else {
      if (currentGroup) {
        entries.push(currentGroup);
      }
      currentGroup = {
        id: msg.id || `grp-${Date.now()}-${Math.random()}`,
        kind: "group",
        role,
        items,
      };
    }
  }

  if (currentGroup) {
    entries.push(currentGroup);
  }

  return entries;
}

export interface ChatViewProps {
  initialSessions?: SessionSummary[];
  initialActiveSessionId?: string | null;
  initialMessages?: IChatMessage[];
  initialTotalMessagesCount?: number;
  /** The user's saved chat language. */
  initialLocale?: Locale;
}

/** The chat, in the language the user picked for it. */
export function ChatView({
  initialLocale = DEFAULT_LOCALE,
  ...props
}: ChatViewProps = {}) {
  return (
    <LocaleProvider initialLocale={initialLocale}>
      <ChatScreen {...props} />
    </LocaleProvider>
  );
}

function ChatScreen({
  initialSessions = [],
  initialActiveSessionId = null,
  initialMessages = [],
  initialTotalMessagesCount = 0,
}: Omit<ChatViewProps, "initialLocale">) {
  const { locale } = useLocale();
  const t = useTranslations(CHAT_TEXT).view;
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialActiveSessionId,
  );
  const [messages, setMessages] = useState<IChatMessage[]>(initialMessages);
  const [totalMessagesCount, setTotalMessagesCount] = useState<number>(
    initialTotalMessagesCount,
  );
  const [sessions, setSessions] = useState<SessionSummary[]>(initialSessions);
  const [inputValue, setInputValue] = useState<string>("");
  const [loading, setLoading] = useState(
    () => !initialActiveSessionId && initialSessions.length === 0,
  );
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState(false);
  const [failure, setFailure] = useState<FriendlyError>();
  const [pinProcessing, setPinProcessing] = useState(false);
  const [pendingActionMsgId, setPendingActionMsgId] = useState<string | null>(
    null,
  );
  const [pendingQuoteCard, setPendingQuoteCard] = useState<Quote | null>(null);
  // Id of the reply that should type itself in. Cleared whenever the transcript
  // is replaced, so switching sessions never replays an old message.
  const [revealId, setRevealId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const isSendingRef = useRef(false);
  const shouldAutoScrollRef = useRef(true);
  const skipNextAutoScrollRef = useRef(false);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior });
    }
  }, []);

  // Update shouldAutoScrollRef on scroll: if user is within 150px of bottom, auto-scroll is enabled
  useEffect(() => {
    const handleScroll = () => {
      const scrollHeight = document.documentElement.scrollHeight;
      const scrollPos = window.scrollY + window.innerHeight;
      const distanceToBottom = scrollHeight - scrollPos;
      shouldAutoScrollRef.current = distanceToBottom < 150;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    if (shouldAutoScrollRef.current || isSendingRef.current || isResponding) {
      scrollToBottom();
    }
  }, [messages, isResponding, scrollToBottom]);

  // Load recent sessions list
  const refreshSessionsList = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/chat/history?list=true");
      if (res.ok) {
        const resJson = await res.json();
        const sessions = resJson.data?.sessions || resJson.sessions;
        if (Array.isArray(sessions)) {
          setSessions(sessions);
        }
      }
    } catch (err) {
      console.error("[ChatView] Error loading sessions list:", err);
    }
  }, []);

  // Initial mount: load latest chat session and list of sessions only if not pre-seeded
  useEffect(() => {
    if (initialActiveSessionId || initialSessions.length > 0) {
      return; // Already pre-seeded by server component!
    }

    let mounted = true;

    async function initChat() {
      setLoading(true);
      try {
        const listRes = await fetch("/api/v1/chat/history?list=true");
        if (listRes.ok) {
          const listJson = await listRes.json();
          const sessions = listJson.data?.sessions || listJson.sessions;
          if (mounted && Array.isArray(sessions)) {
            setSessions(sessions);
          }
        }

        const latestRes = await fetch("/api/v1/chat/history?latest=true");
        if (latestRes.ok) {
          const latestJson = await latestRes.json();
          const session = latestJson.data?.session !== undefined ? latestJson.data.session : latestJson.session;
          if (mounted && session) {
            setActiveSessionId(session.sessionId);
            setMessages(session.messages || []);
            setTotalMessagesCount(session.totalMessages || 0);
          }
        }
      } catch (err) {
        console.error("[ChatView] Error initializing chat:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    initChat();

    return () => {
      mounted = false;
    };
  }, [initialActiveSessionId, initialSessions.length]);

  // Switch to selected session from Recent dropdown
  const handleSelectSession = useCallback(
    async (sessionId: string) => {
      if (sessionId === activeSessionId) return;

      setLoading(true);
      setPendingQuoteCard(null);
      setRevealId(null);
      try {
        const res = await fetch(`/api/v1/chat/history?sessionId=${sessionId}`);
        if (res.ok) {
          const resJson = await res.json();
          const session = resJson.data?.session || resJson.session;
          if (session) {
            setActiveSessionId(session.sessionId);
            setMessages(session.messages || []);
            setTotalMessagesCount(session.totalMessages || 0);
          }
        }
      } catch (err) {
        console.error("[ChatView] Error loading session:", err);
      } finally {
        setLoading(false);
      }
    },
    [activeSessionId],
  );

  // Load all earlier messages for active thread
  const handleLoadAllMessages = useCallback(async () => {
    if (!activeSessionId || loadingEarlier) return;
    setLoadingEarlier(true);
    try {
      const res = await fetch(
        `/api/v1/chat/history?sessionId=${activeSessionId}&all=true`,
      );
      if (res.ok) {
        const resJson = await res.json();
        const session = resJson.data?.session || resJson.session;
        if (session?.messages) {
          skipNextAutoScrollRef.current = true;
          const oldScrollHeight =
            typeof document !== "undefined"
              ? document.documentElement.scrollHeight
              : 0;
          const oldScrollTop = typeof window !== "undefined" ? window.scrollY : 0;

          setMessages(session.messages);
          setTotalMessagesCount(session.messages.length);

          requestAnimationFrame(() => {
            if (
              typeof window !== "undefined" &&
              typeof document !== "undefined"
            ) {
              const heightDiff =
                document.documentElement.scrollHeight - oldScrollHeight;
              window.scrollTo({
                top: oldScrollTop + heightDiff,
                behavior: "instant" as ScrollBehavior,
              });
            }
          });
        }
      }
    } catch (err) {
      console.error("[ChatView] Error loading all messages:", err);
    } finally {
      setLoadingEarlier(false);
    }
  }, [activeSessionId, loadingEarlier]);

  // Delete session handler
  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      try {
        const res = await fetch(`/api/v1/chat/history?sessionId=${sessionId}`, {
          method: "DELETE",
        });
        if (res.ok) {
          setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
          if (activeSessionId === sessionId) {
            setActiveSessionId(null);
            setMessages([]);
            setTotalMessagesCount(0);
          }
        }
      } catch (err) {
        console.error("[ChatView] Error deleting session:", err);
      }
    },
    [activeSessionId],
  );

  // Start fresh chat
  const handleStartNew = useCallback(() => {
    setActiveSessionId(null);
    setMessages([]);
    setTotalMessagesCount(0);
    setInputValue("");
    setIsResponding(false);
    setPinOpen(false);
    setPinError(false);
    setPendingQuoteCard(null);
    setRevealId(null);
  }, []);

  // Send message handler
  const handleSendMessage = useCallback(
    async (customText?: string, attachments?: ChatAttachment[]) => {
      const textToSend = (customText || inputValue).trim();
      // A file on its own is a message, so either half is enough to send.
      if ((!textToSend && !attachments?.length) || isResponding || isSendingRef.current) return;

      isSendingRef.current = true;
      setInputValue("");

      const tempUserMsg: IChatMessage = {
        id: `temp-${Date.now()}`,
        role: "user",
        content: textToSend,
        timestamp: new Date(),
        ...(attachments?.length ? { attachments } : {}),
      };

      setMessages((prev) => [...prev, tempUserMsg]);
      setIsResponding(true);

      try {
        const res = await fetch("/api/v1/chat/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: activeSessionId || undefined,
            message: textToSend,
            attachments: attachments || undefined,
            attachmentIds: attachments?.map((file) => file.id),
            locale,
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const resJson = await res.json();
        const data = resJson.data || resJson;

        if (data.sessionId) {
          setActiveSessionId(data.sessionId);
        }

        if (data.assistantMessage) {
          setRevealId(data.assistantMessage.id ?? null);
          setMessages((prev) => {
            const filtered = prev
              .filter((m) => m.id !== tempUserMsg.id)
              .map((m) =>
                data.assistantMessage.isTransaction &&
                m.isTransaction &&
                m.status === "pending"
                  ? { ...m, status: "cancelled" as const }
                  : m,
              );
            return [
              ...filtered,
              data.userMessage || tempUserMsg,
              data.assistantMessage,
            ];
          });
          setTotalMessagesCount((prev) => prev + 2);
        }

        refreshSessionsList();
      } catch (err) {
        console.error("[ChatView] Error sending message:", err);
        const errorMsg: IChatMessage = {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: t.sendFailed,
          timestamp: new Date(),
        };
        setRevealId(errorMsg.id);
        setMessages((prev) => [...prev, errorMsg]);
      } finally {
        isSendingRef.current = false;
        setIsResponding(false);
      }
    },
    [inputValue, isResponding, activeSessionId, refreshSessionsList, locale, t],
  );

  // Raising PIN sheet on transaction card confirmation
  const handleOpenPin = useCallback(() => {
    const pendingMsg = [...messages].reverse().find(isAwaitingConfirmation);
    // Nothing is waiting for a PIN, e.g. a retry after the card already ran.
    if (!pendingMsg) return;
    setPendingActionMsgId(pendingMsg.id);
    setPinError(false);
    setPinOpen(true);
  }, [messages]);

  // Re-reads the open session so each card shows its real state after a confirm that did not answer cleanly.
  const reloadMessages = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await fetch(
        `/api/v1/chat/history?sessionId=${activeSessionId}`,
      );
      if (!res.ok) return;
      const resJson = await res.json();
      const session = resJson.data?.session || resJson.session;
      if (session?.messages) {
        setMessages(session.messages);
        setTotalMessagesCount(session.totalMessages || 0);
      }
    } catch (err) {
      console.error("[ChatView] Error reloading session:", err);
    }
  }, [activeSessionId]);

  const handleClosePin = useCallback(() => {
    setPinOpen(false);
    setPinError(false);
    setPinProcessing(false);
  }, []);

  // A rejected PIN stays in the sheet, where it can be retyped. Anything else
  // ended the attempt, so it leaves the sheet and says so in plain copy.
  const fail = useCallback((raw?: string) => {
    setFailure(friendlyError(raw, "transaction", locale));
    setPinOpen(false);
    setPinProcessing(false);
  }, [locale]);

  // Complete PIN verification & execute transaction confirmation
  const handlePinComplete = useCallback(
    async (pin: string) => {
      if (!activeSessionId) return;

      setPinProcessing(true);
      setPinError(false);

      const latestPendingMsg = [...messages]
        .reverse()
        .find(isAwaitingConfirmation);
      const targetId = pendingActionMsgId || latestPendingMsg?.id;

      try {
        const res = await fetch("/api/v1/chat/action?action=confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: activeSessionId,
            messageId: targetId || undefined,
            pin,
            updatedCardData: pendingQuoteCard || undefined,
            locale,
          }),
        });

        const resJson = await res.json();
        const data = resJson.data || resJson;

        if (!res.ok) {
          if (res.status === 401) {
            setPinError(true);
            setPinProcessing(false);
          } else {
            fail(data.error || resJson.error);
            reloadMessages();
          }
          return;
        }

        if (data.messages) {
          setMessages(data.messages);
        }

        // Invalidate client balances across memory and localStorage to notify other views immediately
        invalidateClientBalances();

        setPendingActionMsgId(null);
        setPendingQuoteCard(null);
        setPinProcessing(false);
        setPinOpen(false);
        refreshSessionsList();
      } catch (err) {
        fail(errorMessage(err));
        // The server may have finished even though no answer arrived.
        reloadMessages();
      }
    },
    [
      activeSessionId,
      pendingActionMsgId,
      pendingQuoteCard,
      refreshSessionsList,
      fail,
      reloadMessages,
      locale,
    ],
  );

  // Cancel pending transaction proposal
  const handleCancelTransaction = useCallback(async () => {
    setPinOpen(false);
    setPinError(false);
    setPinProcessing(false);

    if (!activeSessionId) return;

    const latestPendingMsg = [...messages]
      .reverse()
      .find((m) => m.isTransaction && m.status === "pending");
    const targetId = pendingActionMsgId || latestPendingMsg?.id;
    if (!targetId) return;

    // Optimistically update local message status to cancelled
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id === targetId) {
          return {
            ...m,
            status: "cancelled",
            cardData: m.cardData
              ? { ...m.cardData, status: "cancelled" }
              : m.cardData,
          };
        }
        return m;
      }),
    );

    try {
      const res = await fetch("/api/v1/chat/action?action=cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: activeSessionId,
          messageId: targetId,
          locale,
        }),
      });

      if (res.ok) {
        const resJson = await res.json();
        const data = resJson.data || resJson;
        if (data.assistantMessage) {
          setRevealId(data.assistantMessage.id);
          setMessages((prev) => [...prev, data.assistantMessage]);
        }
      }
      refreshSessionsList();
    } catch (err) {
      console.error("[ChatView] Error cancelling transaction:", err);
    }
  }, [activeSessionId, pendingActionMsgId, messages, refreshSessionsList, locale]);

  const started = messages.length > 0;
  const hasMoreMessages = totalMessagesCount > messages.length;
  const entries = messagesToChatEntries(messages, revealId);

  return (
    <div className="relative isolate flex min-h-dvh flex-col pb-4">
      <ChatBackdrop soft={started} />

      {/* Header */}
      {pinOpen ? null : (
        <ChatHeader
          onNew={handleStartNew}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
          actions={<ChatLanguageMenu />}
        />
      )}

      {loading ? (
        <div className="flex flex-1 items-center justify-center pt-20">
          <div className="size-6 animate-spin rounded-full border-2 border-jumpa-primary-600 border-t-transparent" />
        </div>
      ) : started ? (
        <>
          <ChatTopFade />
          {/* pt clears ChatTopFade's 90px wash, which starts at the viewport top
              while the scroller starts below the 51px header. */}
          <div className="flex-1 pt-8 pb-2">
            {/* Load Earlier Messages Button */}
            {hasMoreMessages && (
              <div className="flex justify-center mb-3">
                <button
                  type="button"
                  onClick={handleLoadAllMessages}
                  disabled={loadingEarlier}
                  className="flex items-center gap-1.5 rounded-pill bg-jumpa-neutral-100 px-3.5 py-1.5 text-xs font-semibold text-jumpa-primary-950 tap hover:bg-jumpa-neutral-200 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  {loadingEarlier ? (
                    <>
                      <span className="size-3 animate-spin rounded-full border-2 border-jumpa-primary-600 border-t-transparent" />
                      {t.loadingHistory}
                    </>
                  ) : (
                    t.loadEarlier(totalMessagesCount - messages.length)
                  )}
                </button>
              </div>
            )}

            <ChatErrorBoundary fallbackTitle={t.historyUnavailable}>
              <Transcript
                entries={entries}
                onConfirm={handleOpenPin}
                onCancel={handleCancelTransaction}
                onUpdateQuote={setPendingQuoteCard}
                onReply={handleSendMessage}
              />
            </ChatErrorBoundary>

            {isResponding && (
              <div className="mt-5">
                <TypingIndicator />
              </div>
            )}

            <div ref={scrollRef} />
          </div>
        </>
      ) : (
        <>
          <ChatIntro />
          {/* Festive snow on the opening screen only; it stops once the conversation starts. */}
          <Snowfall />
        </>
      )}

      {pinOpen ? null : (
        <ChatDock>
          {started ? null : (
            <SuggestionCard onSelect={(prompt) => handleSendMessage(prompt)} />
          )}
          <ChatComposer
            value={inputValue}
            onChange={setInputValue}
            onSend={(attachments, customText) =>
              handleSendMessage(customText, attachments)
            }
            disabled={isResponding}
          />
        </ChatDock>
      )}

      {/* Transaction PIN Sheet Overlay */}
      {pinOpen ? (
        <TransferPinSheet
          error={pinError}
          pending={pinProcessing}
          onRetry={() => setPinError(false)}
          onClose={handleClosePin}
          onComplete={handlePinComplete}
        />
      ) : null}

      {failure ? (
        <ResultSheet
          title={failure.title}
          message={failure.message}
          onRetry={
            failure.retry
              ? () => {
                  setFailure(undefined);
                  handleOpenPin();
                }
              : undefined
          }
          onClose={() => setFailure(undefined)}
        />
      ) : null}
    </div>
  );
}
