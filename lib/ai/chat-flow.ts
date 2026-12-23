/**
 * Jumpa AI — Standardized Multi-Turn Flow State
 *
 * Multi-step conversational tools (offramp, bridge, swap, savings) collect parameters
 * across several turns via interactive chooser cards ("options", "accounts", "plans").
 *
 * Relying solely on the LLM to re-extract every earlier parameter from plain chat prose
 * is fragile — especially after chooser replies like "Sell my USDC on Solana" or media
 * uploads. This module establishes a single deterministic standard:
 *
 *   1. When a flow tool returns a chooser card, its sanitized accumulated params are
 *      persisted as `flowState` on that assistant message in `ChatLog`.
 *   2. On the next turn, `flowState` is both exposed to the LLM as structured context
 *      and deterministically merged into the incoming tool call arguments via
 *      `mergeFlowArgs`, respecting explicit user resets/overrides.
 *   3. Once the flow completes (transaction card emitted) or the user switches tools,
 *      no `flowState` is saved on the new assistant message, closing the flow cleanly.
 */

export interface ToolFlowState {
  /** The tool that owns this multi-step flow. */
  toolName: string;
  /** Collected parameters accumulated so far across turns. */
  params: Record<string, unknown>;
  /** Optional hint for which step/field the chooser is asking for. */
  awaiting?: string;
}

/** Tools that operate as multi-step interactive chooser wizards. */
export const FLOW_STATE_TOOLS = new Set<string>([
  "offramp_ngn",
  "bridge_tokens",
  "swap_tokens",
  "create_savings_goal",
  "deposit_savings",
  "withdraw_savings",
]);

/** Card types that represent an intermediate chooser step in a flow. */
export const CHOOSER_CARD_TYPES = new Set<string>([
  "options",
  "accounts",
  "plans",
]);

/** Keys that must never be persisted or echoed in flow state. */
const EXCLUDED_FLOW_KEYS = new Set<string>([
  "depositAddress",
  "feeRecipient",
  "pin",
  "password",
  "secret",
]);

function isNonEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

/**
 * Return a clean shallow copy of tool params containing only non-empty,
 * safe-to-persist values.
 */
export function sanitizeFlowParams(
  params?: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!params || typeof params !== "object") return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (EXCLUDED_FLOW_KEYS.has(key)) continue;
    if (!isNonEmptyValue(value)) continue;
    clean[key] = typeof value === "string" ? value.trim() : value;
  }
  return clean;
}

/**
 * Build a ToolFlowState for a flow-capable tool, or return undefined if the tool
 * is not a multi-step flow tool or has no parameters worth persisting.
 */
export function buildFlowState(
  toolName: string,
  params?: Record<string, unknown> | null,
  awaiting?: string,
): ToolFlowState | undefined {
  if (!FLOW_STATE_TOOLS.has(toolName)) return undefined;
  const cleanParams = sanitizeFlowParams(params);
  return {
    toolName,
    params: cleanParams,
    ...(awaiting ? { awaiting } : {}),
  };
}

/**
 * Read the active flow state from the conversation history.
 * A flow is active only when the most recent assistant message carries a `flowState`
 * (meaning the assistant is awaiting the user's answer to a chooser step).
 */
export function getActiveFlowState(
  messages?: Array<{ role?: string; flowState?: ToolFlowState | null }>,
): ToolFlowState | null {
  if (!messages?.length) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role === "assistant") {
      if (msg.flowState?.toolName) {
        return {
          toolName: msg.flowState.toolName,
          params: sanitizeFlowParams(msg.flowState.params),
          ...(msg.flowState.awaiting ? { awaiting: msg.flowState.awaiting } : {}),
        };
      }
      return null;
    }
  }
  return null;
}

const CHANGE_PAYOUT_ACCOUNT_RE =
  /\b(change|different|another|new|switch)\b.*\b(bank|account|destination|recipient)\b/i;

/**
 * Deterministically merge previously collected flow parameters with the new tool call's
 * arguments. New non-empty arguments always win, and tool-specific override/reset rules
 * prevent stale parameters from clashing with explicit user changes.
 */
export function mergeFlowArgs(
  activeFlow: ToolFlowState | null | undefined,
  toolName: string,
  incomingArgs: Record<string, unknown> | undefined,
  userMessage = "",
): Record<string, unknown> {
  const incoming = sanitizeFlowParams(incomingArgs);
  if (!activeFlow || activeFlow.toolName !== toolName) {
    return incoming;
  }

  const base = sanitizeFlowParams(activeFlow.params);

  if (toolName === "offramp_ngn") {
    // User explicitly asked to change destination bank account — clear old bank details
    if (CHANGE_PAYOUT_ACCOUNT_RE.test(userMessage)) {
      delete base.accountNumber;
      delete base.bankName;
      delete base.holderName;
      delete base.beneficiaryName;
      delete base.useAellaAccount;
    }

    // Switching to Jumpa Naira account overrides any external account details
    if (incoming.useAellaAccount === true) {
      delete base.accountNumber;
      delete base.bankName;
      delete base.holderName;
      delete base.beneficiaryName;
    }

    // Providing a new account number invalidates the previous bank/holder/Aella flag
    if (
      typeof incoming.accountNumber === "string" &&
      base.accountNumber &&
      incoming.accountNumber.replace(/\D/g, "") !==
        String(base.accountNumber).replace(/\D/g, "")
    ) {
      delete base.bankName;
      delete base.holderName;
      delete base.beneficiaryName;
      delete base.useAellaAccount;
    }

    // Providing a new beneficiary name invalidates prior account/bank details
    if (
      typeof incoming.beneficiaryName === "string" &&
      base.beneficiaryName !== incoming.beneficiaryName
    ) {
      delete base.accountNumber;
      delete base.bankName;
      delete base.holderName;
      delete base.useAellaAccount;
    }

    // fiatAmount and cryptoAmount are mutually exclusive
    if (incoming.cryptoAmount !== undefined) {
      delete base.fiatAmount;
    } else if (incoming.fiatAmount !== undefined) {
      delete base.cryptoAmount;
    }

    // Changing asset invalidates a stale cryptoToken unless explicitly re-provided
    if (incoming.asset !== undefined && incoming.cryptoToken === undefined) {
      delete base.cryptoToken;
    }
  }

  if (toolName === "bridge_tokens") {
    if (
      incoming.fromChain !== undefined &&
      incoming.toChain === undefined &&
      base.toChain === incoming.fromChain
    ) {
      delete base.toChain;
    }
  }

  if (toolName === "swap_tokens") {
    if (
      incoming.fromToken !== undefined &&
      incoming.toToken === undefined &&
      base.toToken === incoming.fromToken
    ) {
      delete base.toToken;
    }
  }

  return { ...base, ...incoming };
}

/**
 * Format an active flow state as an internal context line for the LLM prompt.
 * `sanitizeDSML` strips this prefix so it can never leak into user-visible text.
 */
export function formatFlowContext(flowState?: ToolFlowState | null): string {
  if (!flowState?.toolName) return "";
  const cleanParams = sanitizeFlowParams(flowState.params);
  if (Object.keys(cleanParams).length === 0) return "";
  const awaitingNote = flowState.awaiting
    ? ` (awaiting: ${flowState.awaiting})`
    : "";
  return `[Context: Active flow ${flowState.toolName}${awaitingNote} with collected params: ${JSON.stringify(cleanParams)}]`;
}
