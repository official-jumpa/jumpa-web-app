"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { ArrowUpRightIcon } from "@/components/ui/icons/arrow-up-right";
import { CheckIcon } from "@/components/ui/icons/check";
import { CloseIcon } from "@/components/ui/icons/close";
import { CopyIcon } from "@/components/ui/icons/copy";
import { GlobeIcon } from "@/components/ui/icons/globe";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/cn";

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

interface AnchorOption {
  id: AnchorId;
  label: string;
  network: "mainnet" | "testnet";
  defaultAsset: string;
  blurb: string;
  /** False for anchors that send X-Frame-Options: DENY (SEP-24 popup flow). */
  supportsIframe: boolean;
}

const ANCHOR_OPTIONS: readonly AnchorOption[] = [
  {
    id: "anclap",
    label: "Anclap",
    network: "mainnet",
    defaultAsset: "ARS",
    blurb: "Deposit or withdraw with Anclap on Stellar.",
    supportsIframe: true,
  },
  {
    id: "moneygram",
    label: "MoneyGram",
    network: "mainnet",
    defaultAsset: "USDC",
    blurb: "Cash-in and cash-out at MoneyGram locations worldwide.",
    supportsIframe: false,
  },
  {
    id: "testanchor",
    label: "Stellar Testnet",
    network: "testnet",
    defaultAsset: "XLM",
    blurb: "Try a simulated deposit or withdrawal on Stellar Testnet.",
    supportsIframe: false,
  },
];

function formatStatusLabel(rawStatus?: string | null): string {
  switch (rawStatus) {
    case "completed":
      return "Completed";
    case "pending_user_transfer_start":
      return "Ready to send";
    case "pending_user_transfer_complete":
    case "pending_anchor":
    case "pending_stellar":
    case "pending_external":
      return "Processing";
    case "error":
    case "expired":
    case "no_market":
    case "too_small":
    case "too_large":
      return "Failed";
    case "refunded":
      return "Refunded";
    default:
      return "Waiting for you";
  }
}

const TERMINAL_ANCHOR_STATUSES = new Set([
  "completed",
  "error",
  "expired",
  "refunded",
  "no_market",
  "too_small",
  "too_large",
]);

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

const FIELD =
  "mt-1.5 h-11 w-full rounded-xl border border-jumpa-neutral-100 bg-jumpa-neutral-50 px-3 text-xs text-jumpa-black " +
  "placeholder:text-jumpa-neutral-300 focus:border-jumpa-primary-600 focus:bg-jumpa-white focus:outline-none";
const LABEL = "text-[11px] leading-4 font-medium text-jumpa-neutral-400";
const CARD = "rounded-xl border border-jumpa-neutral-100 bg-jumpa-neutral-50";

const shorten = (key: string) =>
  key.length > 16 ? `${key.slice(0, 6)}…${key.slice(-6)}` : key;

function inferInitialAnchor(anchorId?: string, anchorName?: string): AnchorId {
  const hint = `${anchorId || ""} ${anchorName || ""}`.toLowerCase();
  if (hint.includes("testanchor") || hint.includes("testnet")) return "testanchor";
  if (hint.includes("moneygram")) return "moneygram";
  return "anclap";
}

/**
 * Live SEP-10 + SEP-24 Interactive Hosted Anchor Sheet.
 *
 * Styled in Jumpa's light sheet design system so third-party hosted SEP-24
 * portals blend naturally inside the drawer.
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
  const [mounted, setMounted] = useState(false);
  const [selectedAnchor, setSelectedAnchor] = useState<AnchorId>(() =>
    inferInitialAnchor(anchorId, anchorName),
  );
  const [availableAssets, setAvailableAssets] = useState<string[]>([]);
  const [assetLimits, setAssetLimits] = useState<
    Record<string, { min?: number; max?: number }>
  >({});
  const [assetCode, setAssetCode] = useState<string>(
    () => initialAssetCode?.toUpperCase() || "ARS",
  );
  const [amount, setAmount] = useState<string>(() => initialAmount || "10");
  const [email, setEmail] = useState<string>(() => userEmail || "");
  const [infoLoading, setInfoLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
    const timer = window.setTimeout(() => setCopied(false), 1600);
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

    fetch(`/api/v1/stellar/sep24/info?anchor=${encodeURIComponent(selectedAnchor)}`)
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
        const limits: Record<string, { min?: number; max?: number }> = {};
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
          setAssetCode(preferred);
          const max = limits[preferred]?.max;
          const min = limits[preferred]?.min;
          setAmount((prev) => {
            const num = Number(prev);
            if (max && (!Number.isFinite(num) || num > max)) {
              return String(Math.min(max, Math.max(min ?? 1, Math.floor(max / 2))));
            }
            if (min && (!Number.isFinite(num) || num < min)) {
              return String(min);
            }
            return prev;
          });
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

  const pollStatus = useCallback(async (active: AnchorSession) => {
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
  }, [onCompleted, amount]);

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
            const rawErr = String(json?.error || "Failed to initiate SEP-24 session");
            const friendlyErr =
              selectedAnchor === "moneygram" &&
              /unable to process|client_domain/i.test(rawErr)
                ? "MoneyGram Access isn't active for this region yet. Choose Anclap or Stellar Testnet to continue."
                : rawErr;
            setErrorMsg(friendlyErr);
            return;
          }

          setPinMode(null);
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
              json?.error || "Failed to submit Stellar withdrawal payment",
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
          err instanceof Error ? err.message : "Network error contacting anchor",
        );
      } finally {
        setPinPending(false);
      }
    },
    [pinMode, selectedAnchor, type, assetCode, amount, email, session],
  );

  if (!isOpen || !mounted) return null;

  const isWithdraw = type === "withdraw";
  const verb = isWithdraw ? "Withdraw" : "Deposit";
  const activeOption =
    ANCHOR_OPTIONS.find((a) => a.id === selectedAnchor) ?? ANCHOR_OPTIONS[0];
  const displayAccount = session?.account || account;
  const displayNetwork = session?.network || activeOption.network;
  const needsWithdrawSubmit =
    isWithdraw &&
    session &&
    liveStatus?.anchorStatus === "pending_user_transfer_start" &&
    !liveStatus.txHash;

  return createPortal(
    <>
      <div className="fixed inset-0 z-60 mx-auto flex max-w-app items-end">
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onClose}
          className="absolute inset-0 animate-fade cursor-default bg-jumpa-black/60 backdrop-blur-xs"
        />

        <div
          role="dialog"
          aria-modal="true"
          aria-label="SEP-24 Hosted Anchor"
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
                  {verb} via Partner
                </h2>
                <span
                  className={cn(
                    "shrink-0 rounded-pill px-2 py-0.5 text-[10px] leading-4 font-semibold",
                    displayNetwork === "mainnet"
                      ? "bg-jumpa-alt-400 text-jumpa-alt-950"
                      : "bg-jumpa-secondary-100 text-jumpa-primary-950",
                  )}
                >
                  {displayNetwork === "mainnet" ? "Stellar" : "Testnet"}
                </span>
              </div>
              <p className="truncate text-[11px] leading-4 text-jumpa-neutral-400">
                {session?.anchorName || activeOption.label}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close SEP-24 sheet"
              className="tap flex size-9 shrink-0 items-center justify-center rounded-xl text-jumpa-neutral-400 hover:bg-jumpa-neutral-50 hover:text-jumpa-black active:scale-90"
            >
              <CloseIcon className="size-4.5" />
            </button>
          </header>

          {!session ? (
            <>
              <div className="flex shrink-0 gap-1.5 overflow-x-auto px-4.5 pb-3 [scrollbar-width:none]">
                {ANCHOR_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={option.id === selectedAnchor}
                    onClick={() => {
                      setSelectedAnchor(option.id);
                      setErrorMsg(null);
                    }}
                    className={cn(
                      "tap shrink-0 rounded-pill px-3 py-1.5 text-[11px] leading-4 font-semibold whitespace-nowrap active:scale-95",
                      option.id === selectedAnchor
                        ? "bg-jumpa-primary-600 text-jumpa-white"
                        : "bg-jumpa-neutral-50 text-jumpa-neutral-400 border border-jumpa-neutral-100 hover:text-jumpa-black",
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="min-h-0 overflow-y-auto overscroll-contain px-4.5 py-2.5">
                <p className="text-[11px] leading-4 text-jumpa-neutral-400">
                  {activeOption.blurb}
                </p>

                {errorMsg ? (
                  <div className="mt-3 rounded-xl border border-jumpa-danger/20 bg-jumpa-danger-50 px-3 py-2.5 text-xs text-jumpa-danger">
                    {errorMsg}
                  </div>
                ) : null}

                <div className="mt-4 flex flex-col gap-3.5">
                  <div>
                    <label className={LABEL} htmlFor="sep24-asset">
                      {infoLoading ? "Asset (loading…)" : "Asset"}
                    </label>
                    <select
                      id="sep24-asset"
                      value={assetCode}
                      onChange={(e) => setAssetCode(e.target.value)}
                      className={FIELD}
                    >
                      {(availableAssets.length > 0
                        ? availableAssets
                        : [assetCode]
                      ).map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className={LABEL} htmlFor="sep24-amount">
                        {verb} amount ({assetCode})
                      </label>
                      {assetLimits[assetCode]?.min !== undefined ||
                      assetLimits[assetCode]?.max !== undefined ? (
                        <span className="text-[10px] text-jumpa-neutral-400">
                          {assetLimits[assetCode]?.min !== undefined
                            ? `Min ${assetLimits[assetCode].min}`
                            : ""}
                          {assetLimits[assetCode]?.min !== undefined &&
                          assetLimits[assetCode]?.max !== undefined
                            ? " · "
                            : ""}
                          {assetLimits[assetCode]?.max !== undefined
                            ? `Max ${assetLimits[assetCode].max}`
                            : ""}
                        </span>
                      ) : null}
                    </div>
                    <input
                      id="sep24-amount"
                      type="number"
                      min={assetLimits[assetCode]?.min ?? 1}
                      max={assetLimits[assetCode]?.max}
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="5"
                      className={FIELD}
                    />
                  </div>

                  <div>
                    <label className={LABEL} htmlFor="sep24-email">
                      Email (optional)
                    </label>
                    <input
                      id="sep24-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={FIELD}
                    />
                  </div>

                  {displayAccount ? (
                    <div>
                      <label className={LABEL} htmlFor="sep24-account">
                        Stellar account
                      </label>
                      <input
                        id="sep24-account"
                        type="text"
                        readOnly
                        value={shorten(displayAccount)}
                        className={cn(
                          FIELD,
                          "cursor-not-allowed bg-jumpa-neutral-50 font-mono text-jumpa-neutral-400",
                        )}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              <footer className="shrink-0 border-t border-jumpa-neutral-100 bg-jumpa-white px-4.5 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setPinError(false);
                    setPinMode("initiate");
                  }}
                  className="tap flex h-12 w-full items-center justify-center gap-2 rounded-pill bg-jumpa-primary-600 text-xs font-semibold text-jumpa-white hover:bg-jumpa-primary-700 active:scale-[0.98]"
                >
                  Continue to {activeOption.label}
                  <ArrowUpRightIcon className="size-3.5" />
                </button>
              </footer>
            </>
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between gap-2 border-y border-jumpa-neutral-100 bg-jumpa-neutral-50 px-4.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-jumpa-neutral-400">
                    Status
                  </p>
                  <p className="truncate text-xs font-semibold text-jumpa-primary-950">
                    {formatStatusLabel(liveStatus?.anchorStatus)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => pollStatus(session)}
                    disabled={refreshing}
                    className="tap rounded-pill border border-jumpa-neutral-100 bg-jumpa-white px-2.5 py-1.5 text-[11px] font-semibold text-jumpa-black hover:bg-jumpa-neutral-50 disabled:opacity-50"
                  >
                    {refreshing ? "Checking…" : "Refresh"}
                  </button>
                  <a
                    href={session.interactiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap flex items-center gap-1 rounded-pill bg-jumpa-secondary-100 px-3 py-1.5 text-[11px] font-semibold text-jumpa-primary-950 hover:opacity-90"
                  >
                    Open in tab
                    <ArrowUpRightIcon className="size-3" />
                  </a>
                </div>
              </div>

              {errorMsg ? (
                <div className="mx-4.5 mt-3 rounded-xl border border-jumpa-danger/20 bg-jumpa-danger-50 px-3 py-2 text-xs text-jumpa-danger">
                  {errorMsg}
                </div>
              ) : null}

              <div className="min-h-0 flex-1 overflow-y-auto px-4.5 py-3">
                {liveStatus?.anchorStatus === "completed" ? (
                  <div className="flex flex-col items-center rounded-2xl border border-jumpa-neutral-100 bg-jumpa-neutral-50 px-5 py-7 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-jumpa-alt-400 text-jumpa-alt-950">
                      <CheckIcon className="size-6" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-jumpa-black">
                      {verb} completed
                    </h3>
                    <p className="mt-1.5 max-w-xs text-xs leading-5 text-jumpa-neutral-400">
                      {liveStatus.amountOut
                        ? `${liveStatus.amountOut} ${session.assetCode} settled via ${activeOption.label}.`
                        : `Your ${session.assetCode} ${verb.toLowerCase()} settled via ${activeOption.label}.`}
                    </p>
                    <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
                      {liveStatus.explorerUrl ? (
                        <a
                          href={liveStatus.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tap flex h-11 w-full items-center justify-center gap-2 rounded-pill bg-jumpa-primary-600 text-xs font-semibold text-jumpa-white hover:bg-jumpa-primary-700"
                        >
                          View on Stellar Expert
                          <ArrowUpRightIcon className="size-3.5" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={onClose}
                        className="tap flex h-11 w-full items-center justify-center rounded-pill border border-jumpa-neutral-100 bg-jumpa-white text-xs font-semibold text-jumpa-black hover:bg-jumpa-neutral-50"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : activeOption.supportsIframe ? (
                  <div className="overflow-hidden rounded-2xl border border-jumpa-neutral-100 bg-jumpa-white shadow-xs">
                    <iframe
                      src={session.interactiveUrl}
                      title={`${session.anchorName} SEP-24 Interactive Portal`}
                      className="h-[52dvh] w-full border-0 bg-white"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-top-navigation-by-user-activation"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col items-center rounded-2xl border border-jumpa-neutral-100 bg-jumpa-neutral-50 px-5 py-7 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-jumpa-secondary-100 text-jumpa-primary-600">
                      <GlobeIcon className="size-6" />
                    </span>
                    <h3 className="mt-3 text-sm font-semibold text-jumpa-black">
                      Continue in {activeOption.label}
                    </h3>
                    <p className="mt-1.5 max-w-xs text-xs leading-5 text-jumpa-neutral-400">
                      Finish your {verb.toLowerCase()} in the secure partner window. Jumpa updates automatically once it&apos;s done.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        window.open(
                          session.interactiveUrl,
                          "jumpa_sep24_portal",
                          "width=480,height=740,noopener,noreferrer",
                        );
                      }}
                      className="tap mt-5 flex h-11 w-full max-w-xs items-center justify-center gap-2 rounded-pill bg-jumpa-primary-600 text-xs font-semibold text-jumpa-white hover:bg-jumpa-primary-700 active:scale-[0.98]"
                    >
                      Open {activeOption.label}
                      <ArrowUpRightIcon className="size-3.5" />
                    </button>
                  </div>
                )}

                <dl className={cn(CARD, "mt-3 flex flex-col gap-2 p-3")}>
                  <Summary label="Provider" value={activeOption.label} />
                  <Summary
                    label="Reference"
                    value={shorten(session.sep24TransactionId)}
                    mono
                  />
                  {liveStatus?.txHash ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[11px] text-jumpa-neutral-400">
                        Stellar Tx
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

              <footer className="shrink-0 border-t border-jumpa-neutral-100 bg-jumpa-white px-4.5 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
                {needsWithdrawSubmit ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPinError(false);
                      setPinMode("withdraw");
                    }}
                    className="tap mb-2 flex h-11 w-full items-center justify-center gap-2 rounded-pill bg-jumpa-primary-600 text-xs font-semibold text-jumpa-white hover:bg-jumpa-primary-700"
                  >
                    Send {session.assetCode} to Anchor (Gasless Fee Bump)
                    <ArrowUpRightIcon className="size-3.5" />
                  </button>
                ) : null}

                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-[10px] leading-4 text-jumpa-neutral-400">
                    <span className="size-1.5 shrink-0 rounded-full bg-jumpa-success" />
                    <span className="truncate font-mono">
                      {shorten(displayAccount)}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={async () =>
                      setCopied(await copyText(displayAccount))
                    }
                    className="tap flex shrink-0 items-center gap-1 text-[10px] leading-4 font-semibold text-jumpa-neutral-400 hover:text-jumpa-black active:scale-95"
                  >
                    {copied ? (
                      <CheckIcon className="size-3 text-jumpa-success" />
                    ) : (
                      <CopyIcon className="size-3" />
                    )}
                    {copied ? "Copied" : "Copy address"}
                  </button>
                </div>
              </footer>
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
              ? "Sending funds to partner…"
              : `Connecting to ${activeOption.label}…`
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

function Summary({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-[11px] leading-4 text-jumpa-neutral-400">
        {label}
      </dt>
      <dd
        className={cn(
          "min-w-0 truncate text-right text-xs leading-4 font-semibold text-jumpa-black",
          mono && "font-mono text-[11px]",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
