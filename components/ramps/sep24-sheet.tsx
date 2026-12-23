"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "@/components/i18n/locale-provider";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { ArrowUpRightIcon } from "@/components/ui/icons/arrow-up-right";
import { CheckIcon } from "@/components/ui/icons/check";
import { CircleInformationIcon } from "@/components/ui/icons/circle-information";
import { CloseIcon } from "@/components/ui/icons/close";
import { CopyIcon } from "@/components/ui/icons/copy";
import { GlobeIcon } from "@/components/ui/icons/globe";
import { RefreshCwIcon } from "@/components/ui/icons/refresh-cw";
import { SealAlertIcon } from "@/components/ui/icons/seal-alert";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Select } from "@/components/ui/select";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/cn";
import { SEP24_TEXT, type Sep24Text } from "@/lib/i18n/sep24";
import { decimalsFor } from "@/lib/token-amount";

export interface Sep24CompletedInfo {
  anchorName: string;
  assetCode: string;
  amount: string;
  txHash: string | null;
  explorerUrl: string | null;
}

export interface Sep24SheetProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted?: (info: Sep24CompletedInfo) => void;
  anchorName?: string;
  anchorId?: string;
  assetCode?: string;
  account?: string;
  userName?: string;
  userEmail?: string;
  type?: "deposit" | "withdraw";
  amount?: string;
}

type AnchorId = "anclap" | "moneygram" | "testanchor";

export interface AnchorOption {
  id: AnchorId;
  label: string;
  /** Short name for the provider switch. */
  tab: string;
  network: "mainnet" | "testnet";
  defaultAsset: string;
  /** False for anchors that send X-Frame-Options: DENY (SEP-24 popup flow). */
  supportsIframe: boolean;
}

const ANCHOR_OPTIONS: readonly AnchorOption[] = [
  {
    id: "anclap",
    label: "Anclap",
    tab: "Anclap",
    network: "mainnet",
    defaultAsset: "ARS",
    supportsIframe: true,
  },
  {
    id: "moneygram",
    label: "MoneyGram",
    tab: "MoneyGram",
    network: "mainnet",
    defaultAsset: "USDC",
    supportsIframe: false,
  },
  {
    id: "testanchor",
    label: "Stellar Testnet",
    tab: "Testnet",
    network: "testnet",
    defaultAsset: "XLM",
    supportsIframe: false,
  },
];

const TERMINAL_ANCHOR_STATUSES = new Set([
  "completed",
  "error",
  "expired",
  "refunded",
  "no_market",
  "too_small",
  "too_large",
]);

/** The anchor holds the funds and is working; nothing for the user to do. */
const PROCESSING_STATUSES = new Set([
  "pending_user_transfer_complete",
  "pending_anchor",
  "pending_stellar",
  "pending_external",
  "pending_trust",
]);

function formatStatusLabel(
  rawStatus: string | null | undefined,
  type: "deposit" | "withdraw",
  text: Sep24Text["status"],
): string {
  if (rawStatus && PROCESSING_STATUSES.has(rawStatus)) return text.processing;
  switch (rawStatus) {
    case "completed":
      return text.completed;
    case "pending_user_transfer_start":
      return type === "deposit" ? text.awaitingPayment : text.readyToSend;
    case "error":
    case "expired":
    case "no_market":
    case "too_small":
    case "too_large":
      return text.failed;
    case "refunded":
      return text.refunded;
    default:
      return text.awaitingYou;
  }
}

const POLL_INTERVAL_MS = 12_000;

interface AnchorSession {
  transactionId: string;
  sep24TransactionId: string;
  interactiveUrl: string;
  sep10Token: string;
  anchorDomain: string;
  anchorName: string;
  network: "mainnet" | "testnet";
  assetCode: string;
  account: string;
  type: "deposit" | "withdraw";
}

interface LiveStatus {
  status: string;
  anchorStatus: string;
  amountOut: string | null;
  txHash: string | null;
  explorerUrl: string | null;
  withdrawAnchorAccount: string | null;
  withdrawMemo: string | null;
  moreInfoUrl: string | null;
  message: string | null;
}

type Limits = { min?: number; max?: number };

const FIELD =
  "h-11 w-full rounded-xl border border-jumpa-neutral-100 bg-jumpa-neutral-50 px-3 text-xs text-jumpa-black " +
  "placeholder:text-jumpa-neutral-300 focus:border-jumpa-primary-600 focus:bg-jumpa-white focus:outline-none";
const LABEL = "text-[11px] leading-4 font-medium text-jumpa-neutral-400";
const CARD = "rounded-xl border border-jumpa-neutral-100 bg-jumpa-neutral-50";
const LINK_BUTTON =
  "tap flex h-11 w-full items-center justify-center gap-2 rounded-pill text-xs font-semibold";

const shorten = (key: string) =>
  key.length > 16 ? `${key.slice(0, 6)}…${key.slice(-6)}` : key;

/** "450.0" → "450"; anything that isn't a number comes back unchanged. */
export function formatAnchorAmount(value: string | number): string {
  const num = Number(value);
  if (value === "" || !Number.isFinite(num)) return String(value);
  return num.toLocaleString("en-US", { maximumFractionDigits: 7 });
}

/** Digits and one decimal point, capped at the asset's precision. */
function sanitizeAmount(raw: string, decimals: number): string {
  const cleaned = raw.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  if (rest.length === 0) return whole;
  return `${whole}.${rest.join("").slice(0, decimals)}`;
}

function inferInitialAnchor(anchorId?: string, anchorName?: string): AnchorId {
  const hint = `${anchorId || ""} ${anchorName || ""}`.toLowerCase();
  if (hint.includes("testanchor") || hint.includes("testnet"))
    return "testanchor";
  if (hint.includes("moneygram")) return "moneygram";
  return "anclap";
}

/** One display name per partner, whatever the chat or the anchor called it. */
export function resolveAnchorOption(
  anchorId?: string,
  anchorName?: string,
): AnchorOption {
  const id = inferInitialAnchor(anchorId, anchorName);
  return ANCHOR_OPTIONS.find((a) => a.id === id) ?? ANCHOR_OPTIONS[0];
}

/** Checked before the PIN, so an out-of-range amount never reaches the anchor. */
function checkAmount(
  amount: string,
  limits: Limits | undefined,
  assetCode: string,
  anchorLabel: string,
  text: Sep24Text["amount"],
): { message: string; fix?: number } | undefined {
  if (!amount.trim()) return undefined;
  const value = Number(amount);
  if (!(value > 0)) return { message: text.aboveZero };
  if (limits?.min !== undefined && value < limits.min) {
    return {
      message: text.atLeast(
        anchorLabel,
        formatAnchorAmount(limits.min),
        assetCode,
      ),
      fix: limits.min,
    };
  }
  if (limits?.max !== undefined && value > limits.max) {
    return {
      message: text.upTo(
        anchorLabel,
        formatAnchorAmount(limits.max),
        assetCode,
      ),
      fix: limits.max,
    };
  }
  return undefined;
}

/** Anchor errors arrive raw ("amount exceeds asset's maximum limit: 50"). */
function friendlyError(
  raw: string,
  anchor: AnchorOption,
  assetCode: string,
  errors: Sep24Text["errors"],
): string {
  if (
    anchor.id === "moneygram" &&
    /unable to process|client_domain/i.test(raw)
  ) {
    return errors.moneygramUnavailable;
  }
  if (/maximum/i.test(raw)) {
    return errors.aboveLimit(anchor.label, assetCode);
  }
  if (/minimum/i.test(raw)) {
    return errors.belowMinimum(anchor.label, assetCode);
  }
  const text = raw.trim();
  const sentence = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

interface Step {
  title: string;
  detail?: string;
}

function progressSteps(
  type: "deposit" | "withdraw",
  anchorLabel: string,
  assetCode: string,
  anchorStatus: string | undefined,
  text: Sep24Text["steps"],
): Step[] {
  if (type === "withdraw") {
    return [
      { title: text.verified },
      {
        title: text.addPayoutDetails(anchorLabel),
        detail: text.opensSecureWindow,
      },
      {
        title: text.sendAsset(assetCode, anchorLabel),
        detail: text.feeCovered,
      },
      {
        title: text.paysYouOut(anchorLabel),
        detail: text.takesMinutes,
      },
    ];
  }
  return [
    { title: text.verified },
    {
      title: text.finishIn(anchorLabel),
      detail:
        anchorStatus === "pending_user_transfer_start"
          ? text.sendPayment(anchorLabel)
          : text.addDetails,
    },
    {
      title: text.confirmsPayment(anchorLabel),
      detail: text.takesMinutes,
    },
    { title: text.arrivesInWallet(assetCode) },
  ];
}

function currentStepIndex(
  type: "deposit" | "withdraw",
  anchorStatus: string | undefined,
  txHash: string | null | undefined,
): number {
  if (anchorStatus === "completed") return 4;
  const processing = Boolean(
    anchorStatus && PROCESSING_STATUSES.has(anchorStatus),
  );
  if (type === "deposit") return processing ? 2 : 1;
  if (anchorStatus === "pending_user_transfer_start") return txHash ? 3 : 2;
  return processing ? 3 : 1;
}

function failureCopy(
  anchorStatus: string,
  verb: string,
  anchorLabel: string,
  text: Sep24Text["failure"],
): { title: string; body: string } {
  switch (anchorStatus) {
    case "refunded":
      return {
        title: text.refundedTitle(verb),
        body: text.refundedBody(anchorLabel),
      };
    case "expired":
      return {
        title: text.expiredTitle,
        body: text.expiredBody(anchorLabel),
      };
    case "too_small":
    case "too_large":
      return {
        title: text.failedTitle(verb),
        body: text.outsideLimitsBody(anchorLabel),
      };
    case "no_market":
      return {
        title: text.failedTitle(verb),
        body: text.noMarketBody(anchorLabel),
      };
    default:
      return {
        title: text.failedTitle(verb),
        body: text.problemBody(anchorLabel, verb),
      };
  }
}

/**
 * Live SEP-10 + SEP-24 hosted anchor sheet: pick a partner and amount, confirm
 * with the PIN, then follow the anchor's progress until the funds settle.
 */
export function Sep24Sheet({
  isOpen,
  onClose,
  onCompleted,
  anchorName,
  anchorId,
  assetCode: initialAssetCode,
  account = "",
  userEmail = "",
  type = "deposit",
  amount: initialAmount = "10",
}: Sep24SheetProps) {
  const t = useTranslations(SEP24_TEXT);
  const [mounted, setMounted] = useState(false);
  const [selectedAnchor, setSelectedAnchor] = useState<AnchorId>(() =>
    inferInitialAnchor(anchorId, anchorName),
  );
  const [availableAssets, setAvailableAssets] = useState<string[]>([]);
  const [assetLimits, setAssetLimits] = useState<Record<string, Limits>>({});
  const [assetCode, setAssetCode] = useState<string>(
    () => initialAssetCode?.toUpperCase() || "ARS",
  );
  const [amount, setAmount] = useState<string>(() => initialAmount || "10");
  const [email, setEmail] = useState<string>(() => userEmail || "");
  const [infoLoading, setInfoLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<"address" | "reference" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [portalOpened, setPortalOpened] = useState(false);

  // PIN modal state (used for both SEP-10 initiate and withdrawal payment submit)
  const [pinMode, setPinMode] = useState<"initiate" | "withdraw" | null>(null);
  const [pinPending, setPinPending] = useState(false);
  const [pinError, setPinError] = useState(false);

  // Active SEP-24 interactive session
  const [session, setSession] = useState<AnchorSession | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);

  useEffect(() => setMounted(true), []);
  useScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pinMode) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, pinMode]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // Fetch live SEP-24 /info whenever the selected anchor changes
  useEffect(() => {
    if (!isOpen || session) return;
    let cancelled = false;
    const preset =
      ANCHOR_OPTIONS.find((a) => a.id === selectedAnchor) ?? ANCHOR_OPTIONS[0];

    setInfoLoading(true);
    setErrorMsg(null);
    // Limits belong to one anchor; never validate against the last one's.
    setAssetLimits({});

    fetch(
      `/api/v1/stellar/sep24/info?anchor=${encodeURIComponent(selectedAnchor)}`,
    )
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json?.success || !json?.data?.info) {
          setAvailableAssets([preset.defaultAsset]);
          setAssetCode(preset.defaultAsset);
          return;
        }
        const bucket =
          type === "withdraw"
            ? json.data.info.withdraw || {}
            : json.data.info.deposit || {};
        const limits: Record<string, Limits> = {};
        const enabledAssets = Object.entries(bucket)
          .filter(([, cfg]: [string, any]) => cfg?.enabled !== false)
          .map(([code, cfg]: [string, any]) => {
            const normalized = code === "native" ? "XLM" : code;
            limits[normalized] = {
              min:
                typeof cfg?.min_amount === "number"
                  ? cfg.min_amount
                  : undefined,
              max:
                typeof cfg?.max_amount === "number"
                  ? cfg.max_amount
                  : undefined,
            };
            return normalized;
          });

        setAssetLimits(limits);
        if (enabledAssets.length > 0) {
          setAvailableAssets(enabledAssets);
          const preferred = enabledAssets.includes(preset.defaultAsset)
            ? preset.defaultAsset
            : enabledAssets[0];
          // Keep the asset the user asked for in chat when this anchor has it.
          setAssetCode((prev) =>
            enabledAssets.includes(prev) ? prev : preferred,
          );
        } else {
          setAvailableAssets([preset.defaultAsset]);
          setAssetCode(preset.defaultAsset);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailableAssets([preset.defaultAsset]);
          setAssetCode(preset.defaultAsset);
        }
      })
      .finally(() => {
        if (!cancelled) setInfoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedAnchor, type, session]);

  const pollStatus = useCallback(
    async (active: AnchorSession) => {
      setRefreshing(true);
      try {
        const res = await fetch(
          `/api/v1/stellar/sep24/status?id=${encodeURIComponent(active.sep24TransactionId)}`,
          {
            headers: { "x-sep10-token": active.sep10Token },
          },
        );
        const json = await res.json();
        if (json?.success && json.data) {
          const next: LiveStatus = {
            status: json.data.status,
            anchorStatus: json.data.anchorStatus,
            amountOut: json.data.amountOut || null,
            txHash: json.data.txHash || null,
            explorerUrl: json.data.explorerUrl || null,
            withdrawAnchorAccount: json.data.withdrawAnchorAccount || null,
            withdrawMemo: json.data.withdrawMemo || null,
            moreInfoUrl: json.data.moreInfoUrl || null,
            message: json.data.message || null,
          };
          setLiveStatus(next);
          if (next.anchorStatus === "completed") {
            onCompleted?.({
              anchorName: active.anchorName,
              assetCode: active.assetCode,
              amount: next.amountOut || amount,
              txHash: next.txHash,
              explorerUrl: next.explorerUrl,
            });
          }
        }
      } catch {
        // ignore transient polling errors
      } finally {
        setRefreshing(false);
      }
    },
    [onCompleted, amount],
  );

  const isTerminal = Boolean(
    liveStatus?.anchorStatus &&
      TERMINAL_ANCHOR_STATUSES.has(liveStatus.anchorStatus),
  );

  // Poll gently (every 12s) ONLY while sheet is open, tab is visible, and status is non-terminal.
  // Also listen for SEP-24 postMessage events for instant updates.
  useEffect(() => {
    if (!isOpen || !session || isTerminal) return;

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        pollStatus(session);
      }
    }, POLL_INTERVAL_MS);

    const onMessage = (event: MessageEvent) => {
      if (event.data?.transaction?.id === session.sep24TransactionId) {
        pollStatus(session);
      }
    };
    const onFocus = () => pollStatus(session);
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
    };
  }, [isOpen, session, isTerminal, pollStatus]);

  const handlePinComplete = useCallback(
    async (pin: string) => {
      setPinPending(true);
      setPinError(false);
      setErrorMsg(null);
      const anchor =
        ANCHOR_OPTIONS.find((a) => a.id === selectedAnchor) ??
        ANCHOR_OPTIONS[0];

      try {
        if (pinMode === "initiate") {
          const res = await fetch("/api/v1/stellar/sep24/initiate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pin,
              anchor: selectedAnchor,
              type,
              assetCode,
              amount: amount.trim() || undefined,
              email: email.trim() || undefined,
            }),
          });
          const json = await res.json();
          if (!res.ok || !json?.success) {
            if (res.status === 401) {
              setPinError(true);
              return;
            }
            setPinMode(null);
            setErrorMsg(
              friendlyError(
                String(json?.error || t.errors.partnerUnreachable),
                anchor,
                assetCode,
                t.errors,
              ),
            );
            return;
          }

          setPinMode(null);
          setPortalOpened(false);
          setSession(json.data as AnchorSession);
          setLiveStatus({
            status: "PENDING",
            anchorStatus: "incomplete",
            amountOut: null,
            txHash: null,
            explorerUrl: null,
            withdrawAnchorAccount: null,
            withdrawMemo: null,
            moreInfoUrl: null,
            message: null,
          });
        } else if (pinMode === "withdraw" && session) {
          const res = await fetch("/api/v1/stellar/sep24/withdraw-submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pin,
              sep24TransactionId: session.sep24TransactionId,
              amount: amount.trim() || undefined,
            }),
          });
          const json = await res.json();
          if (!res.ok || !json?.success) {
            if (res.status === 401) {
              setPinError(true);
              return;
            }
            setPinMode(null);
            setErrorMsg(
              friendlyError(
                String(json?.error || t.errors.paymentNotSent),
                anchor,
                session.assetCode,
                t.errors,
              ),
            );
            return;
          }

          setPinMode(null);
          setLiveStatus((prev) => ({
            status: prev?.status || "PENDING",
            anchorStatus: "pending_stellar",
            amountOut: prev?.amountOut || null,
            txHash: json.data.txHash,
            explorerUrl: json.data.explorerUrl,
            withdrawAnchorAccount: prev?.withdrawAnchorAccount || null,
            withdrawMemo: prev?.withdrawMemo || null,
            moreInfoUrl: prev?.moreInfoUrl || null,
            message: "Stellar payment broadcast via Jumpa Fee Bump.",
          }));
        }
      } catch (err) {
        setPinMode(null);
        setErrorMsg(
          err instanceof Error
            ? friendlyError(err.message, anchor, assetCode, t.errors)
            : t.errors.networkError,
        );
      } finally {
        setPinPending(false);
      }
    },
    [pinMode, selectedAnchor, type, assetCode, amount, email, session, t],
  );

  if (!isOpen || !mounted) return null;

  const isWithdraw = type === "withdraw";
  const verb = isWithdraw ? t.verb.withdraw : t.verb.deposit;
  const activeOption =
    ANCHOR_OPTIONS.find((a) => a.id === selectedAnchor) ?? ANCHOR_OPTIONS[0];
  const displayAccount = session?.account || account;
  const displayNetwork = session?.network || activeOption.network;
  const anchorStatus = liveStatus?.anchorStatus;
  const needsWithdrawSubmit = Boolean(
    isWithdraw &&
      session &&
      anchorStatus === "pending_user_transfer_start" &&
      !liveStatus?.txHash,
  );

  const limits = assetLimits[assetCode];
  const amountProblem = checkAmount(
    amount,
    limits,
    assetCode,
    activeOption.label,
    t.amount,
  );
  const canContinue = !infoLoading && !amountProblem;
  const limitText = [
    limits?.min !== undefined
      ? t.form.min(formatAnchorAmount(limits.min))
      : null,
    limits?.max !== undefined
      ? t.form.max(formatAnchorAmount(limits.max))
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const assetOptions = (
    availableAssets.length > 0 ? availableAssets : [assetCode]
  ).map((code) => ({ value: code, label: code }));

  const copy = async (value: string, key: "address" | "reference") => {
    if (await copyText(value)) setCopied(key);
  };

  const startOver = () => {
    setSession(null);
    setLiveStatus(null);
    setErrorMsg(null);
    setPortalOpened(false);
  };

  const openPortal = () => {
    if (!session) return;
    window.open(
      session.interactiveUrl,
      "jumpa_sep24_portal",
      "width=480,height=740,noopener,noreferrer",
    );
    setPortalOpened(true);
  };

  const failed = isTerminal && anchorStatus !== "completed";
  const awaitingUser =
    Boolean(session) &&
    !isTerminal &&
    currentStepIndex(type, anchorStatus, liveStatus?.txHash) === 1;

  return createPortal(
    <>
      <div className="fixed inset-0 z-60 mx-auto flex max-w-app items-end">
        <button
          type="button"
          aria-label={t.header.dismiss}
          onClick={onClose}
          className="absolute inset-0 animate-fade cursor-default bg-jumpa-black/60 backdrop-blur-xs"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.header.title(verb, activeOption.label)}
          className="relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[32px] border-t border-jumpa-black/5 bg-jumpa-white text-jumpa-black shadow-2xl animate-sheet-up"
        >
          <span
            aria-hidden="true"
            className="mx-auto mt-3 block h-1.5 w-24 shrink-0 rounded-pill bg-jumpa-neutral-75"
          />

          <header className="flex shrink-0 items-center gap-3 px-4.5 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-jumpa-secondary-100 text-jumpa-primary-600">
              <GlobeIcon className="size-4.5" />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm leading-5 font-semibold text-jumpa-black">
                  {t.header.title(verb, activeOption.label)}
                </h2>
                <span
                  className={cn(
                    "shrink-0 rounded-pill px-2 py-0.5 text-[10px] leading-4 font-semibold",
                    displayNetwork === "mainnet"
                      ? "bg-jumpa-alt-400 text-jumpa-alt-950"
                      : "bg-jumpa-secondary-100 text-jumpa-primary-950",
                  )}
                >
                  {displayNetwork === "mainnet" ? t.header.live : "Testnet"}
                </span>
              </div>
              <p className="truncate text-[11px] leading-4 text-jumpa-neutral-400">
                {isWithdraw ? t.header.paidOutFrom : t.header.landsIn}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t.header.close}
              className="tap flex size-9 shrink-0 items-center justify-center rounded-xl text-jumpa-neutral-400 hover:bg-jumpa-neutral-50 hover:text-jumpa-black active:scale-90"
            >
              <CloseIcon className="size-4.5" />
            </button>
          </header>

          {!session ? (
            <>
              <div className="flex shrink-0 flex-col gap-2 px-4.5 pb-3">
                <SegmentedToggle
                  variant="track"
                  slide
                  value={selectedAnchor}
                  options={ANCHOR_OPTIONS.map((option) => ({
                    value: option.id,
                    label: option.tab,
                  }))}
                  onChange={(id) => {
                    setSelectedAnchor(id);
                    setErrorMsg(null);
                  }}
                />
                <p className="flex gap-1.5 text-[11px] leading-4 text-jumpa-neutral-400">
                  <CircleInformationIcon className="mt-0.5 size-3 shrink-0" />
                  <span>{t.blurb[activeOption.id]}</span>
                </p>
              </div>

              <div className="min-h-0 overflow-y-auto overscroll-contain px-4.5 pt-1 pb-4">
                {errorMsg ? <Notice>{errorMsg}</Notice> : null}

                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className={LABEL} htmlFor="sep24-amount">
                        {isWithdraw ? t.form.youWithdraw : t.form.youDeposit}
                      </label>
                      {infoLoading ? (
                        <span
                          aria-hidden="true"
                          className="h-3 w-20 animate-pulse rounded-pill bg-jumpa-neutral-100"
                        />
                      ) : limitText ? (
                        <span className="text-[10px] leading-4 text-jumpa-neutral-400">
                          {limitText} {assetCode}
                        </span>
                      ) : null}
                    </div>

                    <div
                      className={cn(
                        "flex h-16 items-center gap-3 rounded-surface border bg-jumpa-neutral-50 pr-3 pl-4 focus-within:bg-jumpa-white",
                        amountProblem
                          ? "border-jumpa-danger"
                          : "border-jumpa-neutral-100 focus-within:border-jumpa-primary-600",
                      )}
                    >
                      <input
                        id="sep24-amount"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={amount}
                        onChange={(e) =>
                          setAmount(
                            sanitizeAmount(
                              e.target.value,
                              decimalsFor(assetCode),
                            ),
                          )
                        }
                        placeholder="0.00"
                        aria-invalid={Boolean(amountProblem)}
                        className="min-w-0 flex-1 bg-transparent text-2xl leading-8 font-semibold text-jumpa-black outline-none placeholder:text-jumpa-neutral-300"
                      />
                      <Select
                        variant="pill"
                        label={t.form.asset}
                        value={assetCode}
                        options={assetOptions}
                        disabled={infoLoading || assetOptions.length < 2}
                        onValueChange={setAssetCode}
                      />
                    </div>

                    {amountProblem ? (
                      <div className="flex items-start justify-between gap-2">
                        <FieldError>{amountProblem.message}</FieldError>
                        {amountProblem.fix !== undefined ? (
                          <button
                            type="button"
                            onClick={() => setAmount(String(amountProblem.fix))}
                            className="tap shrink-0 text-[10px] leading-3.5 font-semibold text-jumpa-primary-600 active:scale-95"
                          >
                            {t.form.applyAmount(
                              formatAnchorAmount(amountProblem.fix),
                            )}
                          </button>
                        ) : null}
                      </div>
                    ) : !amount.trim() ? (
                      <p className="text-[10px] leading-3.5 text-jumpa-neutral-400">
                        {t.form.leaveBlank(activeOption.label)}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-2">
                    <label className={LABEL} htmlFor="sep24-email">
                      {t.form.email}{" "}
                      <span className="font-normal">· {t.form.optional}</span>
                    </label>
                    <input
                      id="sep24-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.form.emailPlaceholder}
                      className={FIELD}
                    />
                    <p className="text-[10px] leading-3.5 text-jumpa-neutral-400">
                      {t.form.emailShared(activeOption.label)}
                    </p>
                  </div>

                  {displayAccount ? (
                    <div
                      className={cn(
                        CARD,
                        "flex items-center justify-between gap-3 px-3 py-2.5",
                      )}
                    >
                      <div className="min-w-0">
                        <p className={LABEL}>
                          {isWithdraw ? t.form.fromWallet : t.form.toWallet}
                        </p>
                        <p className="truncate font-mono text-xs leading-4 font-semibold text-jumpa-black">
                          {shorten(displayAccount)}
                        </p>
                      </div>
                      <CopyButton
                        copied={copied === "address"}
                        label={t.form.copyAddress}
                        onCopy={() => copy(displayAccount, "address")}
                      />
                    </div>
                  ) : null}

                  <div className={cn(CARD, "flex flex-col gap-2.5 p-3")}>
                    <p className={LABEL}>{t.steps.nextTitle}</p>
                    <ol className="flex flex-col gap-2">
                      {(isWithdraw
                        ? [
                            t.steps.confirmWithPin,
                            t.steps.addPayoutDetails(activeOption.label),
                            t.steps.sendTheAsset(assetCode),
                          ]
                        : [
                            t.steps.confirmWithPin,
                            t.steps.finishInSecureWindow(activeOption.label),
                            t.steps.arrivesInJumpaWallet(assetCode),
                          ]
                      ).map((text, index) => (
                        <li
                          key={text}
                          className="flex items-center gap-2.5 text-xs leading-4 text-jumpa-black"
                        >
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-jumpa-secondary-100 text-[10px] leading-3 font-semibold text-jumpa-primary-600">
                            {index + 1}
                          </span>
                          {text}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>

              <footer className="shrink-0 border-t border-jumpa-neutral-100 bg-jumpa-white px-4.5 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
                <Button
                  variant={canContinue ? "brand" : "softBrand"}
                  size="cta"
                  disabled={!canContinue}
                  onClick={() => {
                    setErrorMsg(null);
                    setPinError(false);
                    setPinMode("initiate");
                  }}
                >
                  <span className="flex items-center gap-2">
                    {infoLoading
                      ? t.form.checking(activeOption.label)
                      : t.form.continueTo(activeOption.label)}
                    {canContinue ? (
                      <ArrowUpRightIcon className="size-3.5" />
                    ) : null}
                  </span>
                </Button>
              </footer>
            </>
          ) : (
            <>
              <div
                aria-live="polite"
                className="flex shrink-0 items-center justify-between gap-3 border-y border-jumpa-neutral-100 bg-jumpa-neutral-50 px-4.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      anchorStatus === "completed"
                        ? "bg-jumpa-success"
                        : failed
                          ? "bg-jumpa-danger"
                          : "animate-pulse bg-jumpa-primary-600",
                    )}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs leading-4 font-semibold text-jumpa-black">
                      {formatStatusLabel(anchorStatus, type, t.status)}
                    </p>
                    {!isTerminal ? (
                      <p className="truncate text-[10px] leading-3.5 text-jumpa-neutral-400">
                        {t.status.updatesAutomatically}
                      </p>
                    ) : null}
                  </div>
                </div>

                {!isTerminal ? (
                  <button
                    type="button"
                    onClick={() => pollStatus(session)}
                    disabled={refreshing}
                    className="tap flex shrink-0 items-center gap-1.5 rounded-pill bg-jumpa-white px-3 py-1.5 text-[11px] leading-4 font-semibold text-jumpa-primary-600 inset-ring inset-ring-jumpa-neutral-100 disabled:text-jumpa-neutral-400"
                  >
                    <RefreshCwIcon
                      className={cn("size-3", refreshing && "animate-spin")}
                    />
                    {refreshing ? t.status.checking : t.status.checkNow}
                  </button>
                ) : null}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4.5 py-3">
                {errorMsg ? <Notice>{errorMsg}</Notice> : null}

                {anchorStatus === "completed" ? (
                  <ResultPanel
                    tone="done"
                    title={t.result.completeTitle(verb)}
                    body={
                      isWithdraw
                        ? t.result.payoutSent(activeOption.label)
                        : liveStatus?.amountOut
                          ? t.result.amountInWallet(
                              formatAnchorAmount(liveStatus.amountOut),
                              session.assetCode,
                            )
                          : t.result.assetInWallet(session.assetCode)
                    }
                  >
                    <Button variant="brand" size="cta" onClick={onClose}>
                      {t.result.done}
                    </Button>
                    {liveStatus?.explorerUrl ? (
                      <a
                        href={liveStatus.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(LINK_BUTTON, "text-jumpa-primary-600")}
                      >
                        {t.result.viewOnExplorer}
                        <ArrowUpRightIcon className="size-3.5" />
                      </a>
                    ) : null}
                  </ResultPanel>
                ) : failed && anchorStatus ? (
                  <ResultPanel
                    tone="error"
                    {...failureCopy(
                      anchorStatus,
                      verb,
                      activeOption.label,
                      t.failure,
                    )}
                    note={liveStatus?.message ?? undefined}
                  >
                    <Button variant="brand" size="cta" onClick={startOver}>
                      {t.result.tryAgain}
                    </Button>
                    <button
                      type="button"
                      onClick={onClose}
                      className={cn(LINK_BUTTON, "text-jumpa-neutral-400")}
                    >
                      {t.header.close}
                    </button>
                  </ResultPanel>
                ) : activeOption.supportsIframe ? (
                  <div className="flex flex-col gap-2">
                    <div className="overflow-hidden rounded-2xl border border-jumpa-neutral-100 bg-jumpa-white shadow-xs">
                      <iframe
                        src={session.interactiveUrl}
                        title={t.portal.windowTitle(activeOption.label)}
                        className="h-[52dvh] w-full border-0 bg-jumpa-white"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-top-navigation-by-user-activation"
                      />
                    </div>
                    <a
                      href={session.interactiveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tap flex items-center justify-center gap-1 text-[11px] leading-4 font-semibold text-jumpa-primary-600"
                    >
                      {t.portal.notLoading}
                      <ArrowUpRightIcon className="size-3" />
                    </a>
                  </div>
                ) : (
                  <ProgressSteps
                    steps={progressSteps(
                      type,
                      activeOption.label,
                      session.assetCode,
                      anchorStatus,
                      t.steps,
                    )}
                    current={currentStepIndex(
                      type,
                      anchorStatus,
                      liveStatus?.txHash,
                    )}
                  />
                )}

                <dl className={cn(CARD, "mt-3 flex flex-col gap-2 p-3")}>
                  <Summary
                    label={t.summary.provider}
                    value={activeOption.label}
                  />
                  {amount.trim() && anchorStatus !== "completed" ? (
                    <Summary
                      label={t.summary.amount}
                      value={`${formatAnchorAmount(amount)} ${session.assetCode}`}
                    />
                  ) : null}
                  <Summary
                    label={t.summary.reference}
                    mono
                    value={shorten(session.sep24TransactionId)}
                    action={
                      <CopyButton
                        copied={copied === "reference"}
                        label={t.summary.copyReference}
                        onCopy={() =>
                          copy(session.sep24TransactionId, "reference")
                        }
                      />
                    }
                  />
                  {displayAccount ? (
                    <Summary
                      label={t.summary.wallet}
                      mono
                      value={shorten(displayAccount)}
                      action={
                        <CopyButton
                          copied={copied === "address"}
                          label={t.form.copyAddress}
                          onCopy={() => copy(displayAccount, "address")}
                        />
                      }
                    />
                  ) : null}
                  {liveStatus?.txHash ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[11px] leading-4 text-jumpa-neutral-400">
                        {t.summary.stellarTx}
                      </dt>
                      <dd>
                        <a
                          href={liveStatus.explorerUrl || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-jumpa-primary-600 underline"
                        >
                          {shorten(liveStatus.txHash)}
                          <ArrowUpRightIcon className="size-3" />
                        </a>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>

              {needsWithdrawSubmit ||
              (awaitingUser && !activeOption.supportsIframe) ? (
                <footer className="shrink-0 border-t border-jumpa-neutral-100 bg-jumpa-white px-4.5 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
                  {needsWithdrawSubmit ? (
                    <Button
                      variant="brand"
                      size="cta"
                      onClick={() => {
                        setPinError(false);
                        setPinMode("withdraw");
                      }}
                    >
                      {t.portal.sendButton(
                        session.assetCode,
                        activeOption.label,
                      )}
                    </Button>
                  ) : (
                    <Button variant="brand" size="cta" onClick={openPortal}>
                      <span className="flex items-center gap-2">
                        {portalOpened
                          ? t.portal.reopen(activeOption.label)
                          : t.portal.open(activeOption.label)}
                        <ArrowUpRightIcon className="size-3.5" />
                      </span>
                    </Button>
                  )}
                </footer>
              ) : null}
            </>
          )}
        </div>
      </div>

      {pinMode ? (
        <TransferPinSheet
          error={pinError}
          pending={pinPending}
          zIndexClass="z-[65]"
          pendingLabel={
            pinMode === "withdraw"
              ? t.pin.sendingToPartner
              : t.pin.connectingTo(activeOption.label)
          }
          onComplete={handlePinComplete}
          onRetry={() => setPinError(false)}
          onClose={() => {
            if (!pinPending) setPinMode(null);
          }}
        />
      ) : null}
    </>,
    document.body,
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="mb-3 flex items-start gap-2 rounded-xl bg-jumpa-danger-50 px-3 py-2.5 text-xs leading-4 font-medium text-jumpa-danger"
    >
      <SealAlertIcon className="size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function CopyButton({
  copied,
  label,
  onCopy,
}: {
  copied: boolean;
  label: string;
  onCopy: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={label}
      className="tap flex size-7 shrink-0 items-center justify-center rounded-lg text-jumpa-neutral-400 hover:bg-jumpa-white hover:text-jumpa-black active:scale-90"
    >
      {copied ? (
        <CheckIcon className="size-3.5 text-jumpa-success" />
      ) : (
        <CopyIcon className="size-3.5" />
      )}
    </button>
  );
}

function ProgressSteps({ steps, current }: { steps: Step[]; current: number }) {
  return (
    <ol className="flex flex-col rounded-2xl border border-jumpa-neutral-100 bg-jumpa-white p-3.5">
      {steps.map((step, index) => {
        const state =
          index < current ? "done" : index === current ? "current" : "todo";
        const last = index === steps.length - 1;
        return (
          <li
            key={step.title}
            aria-current={state === "current" ? "step" : undefined}
            className="flex gap-3"
          >
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] leading-3 font-semibold",
                  state === "done"
                    ? "bg-jumpa-primary-600 text-jumpa-white"
                    : state === "current"
                      ? "bg-jumpa-white text-jumpa-primary-600 inset-ring-2 inset-ring-jumpa-primary-600"
                      : "bg-jumpa-neutral-50 text-jumpa-neutral-400 inset-ring inset-ring-jumpa-neutral-100",
                )}
              >
                {state === "done" ? (
                  <CheckIcon className="size-3.5" />
                ) : (
                  index + 1
                )}
              </span>
              {last ? null : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "my-1 w-px flex-1",
                    index < current
                      ? "bg-jumpa-primary-600"
                      : "bg-jumpa-neutral-100",
                  )}
                />
              )}
            </div>
            <div className={cn("min-w-0 pt-0.5", last ? "" : "pb-4")}>
              <p
                className={cn(
                  "text-xs leading-5 font-semibold",
                  state === "todo"
                    ? "text-jumpa-neutral-400"
                    : "text-jumpa-black",
                )}
              >
                {step.title}
              </p>
              {state === "current" && step.detail ? (
                <p className="text-[11px] leading-4 text-jumpa-neutral-400">
                  {step.detail}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ResultPanel({
  tone,
  title,
  body,
  note,
  children,
}: {
  tone: "done" | "error";
  title: string;
  body: string;
  /** The anchor's own message, when it sent one. */
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-jumpa-neutral-100 bg-jumpa-neutral-50 px-5 py-7 text-center">
      <span
        className={cn(
          "flex size-12 items-center justify-center rounded-2xl",
          tone === "done"
            ? "bg-jumpa-alt-400 text-jumpa-alt-950"
            : "bg-jumpa-danger-50 text-jumpa-danger",
        )}
      >
        {tone === "done" ? (
          <CheckIcon className="size-6" />
        ) : (
          <SealAlertIcon className="size-6" />
        )}
      </span>
      <h3 className="mt-3 text-sm font-semibold text-jumpa-black">{title}</h3>
      <p className="mt-1.5 max-w-xs text-xs leading-5 text-jumpa-neutral-400">
        {body}
      </p>
      {note ? (
        <p className="mt-2 max-w-xs text-[11px] leading-4 text-jumpa-neutral-400 italic">
          “{note}”
        </p>
      ) : null}
      <div className="mt-5 flex w-full max-w-xs flex-col gap-1">{children}</div>
    </div>
  );
}

function Summary({
  label,
  value,
  mono,
  action,
}: {
  label: string;
  value: string;
  mono?: boolean;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="shrink-0 text-[11px] leading-4 text-jumpa-neutral-400">
        {label}
      </dt>
      <dd className="flex min-w-0 items-center gap-1">
        <span
          className={cn(
            "min-w-0 truncate text-right text-xs leading-4 font-semibold text-jumpa-black",
            mono && "font-mono text-[11px]",
          )}
        >
          {value}
        </span>
        {/* -my-1.5: the 28px tap target overhangs the 16px row instead of growing it. */}
        {action ? <span className="-my-1.5 flex">{action}</span> : null}
      </dd>
    </div>
  );
}
