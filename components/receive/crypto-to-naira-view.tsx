"use client";

import { useState } from "react";
import type { NairaAccountSummary } from "@/components/receive/naira-bank-details-card";
import { DetailList, DetailRow } from "@/components/transfer/detail-list";
import { assetOptions, QuoteLeg } from "@/components/transfer/quote-leg";
import { ReviewSheet } from "@/components/transfer/review-sheet";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { TransferSuccess } from "@/components/transfer/transfer-success";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Notice, NoticeAction } from "@/components/ui/notice";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select, type SelectOption } from "@/components/ui/select";
import { useOfframpQuote } from "@/hooks/use-offramp-quote";
import { CHAINS } from "@/lib/blockchain";
import { invalidateClientBalances } from "@/lib/client-events";
import { cn } from "@/lib/cn";
import { FLAGS } from "@/lib/flags";
import {
  formatNaira,
  formatStable,
  type NairaToken,
} from "@/lib/naira-deposit";
import { formatAmount, sanitiseAmount } from "@/lib/transfer";

type Sheet = "review" | "pin" | null;
type Stage = "form" | "done";

const NAIRA_OPTION: SelectOption[] = [
  { value: "NGN", label: "NGN", icon: FLAGS.NG },
];

/** Tokens supported for offramp on each chain (mirrors SwapView's NETWORK_ASSETS pattern). */
const CHAIN_TOKENS = {
  base: ["USDC"] as const,
  solana: ["USDC", "USDT"] as const,
  ethereum: ["USDC", "USDT"] as const,
  tron: ["USDC", "USDT"] as const,
  stellar: ["USDC"] as const,
} as const;

type OfframpChain = keyof typeof CHAIN_TOKENS;

const ALL_CHAINS: OfframpChain[] = [
  "base",
  "solana",
  "ethereum",
  "tron",
  "stellar",
];

const CHAIN_LOGO: Record<OfframpChain, string> = {
  stellar: "/coins/xlm.webp",
  base: "/coins/base.webp",
  solana: "/coins/sol.webp",
  ethereum: "/coins/eth.webp",
  tron: "/coins/trx.webp",
};

const NETWORK_OPTIONS: SelectOption[] = ALL_CHAINS.map((id) => ({
  value: id,
  label: CHAINS[id]?.name ?? id,
  icon: CHAIN_LOGO[id],
}));

function pickInitialChain(
  token: NairaToken,
  chainBalances: Record<string, string>,
): OfframpChain {
  const supported = ALL_CHAINS.filter((c) =>
    (CHAIN_TOKENS[c] as readonly string[]).includes(token),
  );
  // Prefer the first chain where the user actually holds a positive balance of `token`
  const funded = supported.find(
    (c) => (Number(chainBalances[`${c}:${token.toLowerCase()}`] || "0") || 0) > 0,
  );
  return funded ?? supported[0] ?? "base";
}

const AMOUNT_TEXT =
  "w-full min-w-0 bg-transparent text-base leading-4 font-medium text-jumpa-black";

/**
 * Convert Crypto to Naira: matches NairaDepositView's layout and SwapView's
 * chain-driven token/balance model, selling USDC/USDT into the user's Jumpa Naira account.
 */
export function CryptoToNairaView({
  initialToken,
  chainBalances,
  nairaAccount,
}: {
  initialToken: NairaToken;
  /** Per-chain balances keyed by `${chain}:${symbol.toLowerCase()}` (e.g. "solana:usdc"). */
  chainBalances: Record<string, string>;
  nairaAccount?: NairaAccountSummary | null;
}) {
  const [stage, setStage] = useState<Stage>("form");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [chain, setChain] = useState<OfframpChain>(() =>
    pickInitialChain(initialToken, chainBalances),
  );
  const [token, setToken] = useState<NairaToken>(initialToken);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string>();
  const [pinError, setPinError] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [creditedNaira, setCreditedNaira] = useState(0);

  const activeTokens = CHAIN_TOKENS[chain];
  const tokenOptions = assetOptions(activeTokens);

  const asset = `${chain}:${token.toLowerCase()}`;
  const rawBalance = chainBalances[asset] ?? "0";
  const availableNum = Number(rawBalance) || 0;
  const cryptoNum = Number(amount) || 0;

  const quote = useOfframpQuote(cryptoNum, asset);
  const hasBankAccount = Boolean(
    nairaAccount?.hasAccount &&
      nairaAccount.accountNumber &&
      nairaAccount.bankName &&
      nairaAccount.accountName,
  );

  const handleChainChange = (nextChain: string) => {
    const net = nextChain as OfframpChain;
    if (net === chain) return;
    setChain(net);
    const nextTokens = CHAIN_TOKENS[net] as readonly NairaToken[];
    if (!nextTokens.includes(token)) {
      setToken(nextTokens[0]);
    }
    setAmount("");
    setError(undefined);
  };

  const handleTokenChange = (nextToken: string) => {
    const picked = nextToken as NairaToken;
    if (picked === token) return;
    setToken(picked);
    setAmount("");
    setError(undefined);
  };

  const insufficientBalance = cryptoNum > 0 && cryptoNum > availableNum;
  const formError =
    quote.error ??
    (insufficientBalance
      ? `Insufficient ${token} balance on ${CHAINS[chain]?.name ?? chain} (${formatStable(availableNum)} ${token} available).`
      : undefined);

  const canContinue =
    hasBankAccount &&
    cryptoNum > 0 &&
    !insufficientBalance &&
    !quote.loading &&
    !formError &&
    Boolean(quote.received && quote.received > 0);

  const handleContinue = () => {
    if (!hasBankAccount) {
      setError("Create a Naira account first to receive funds.");
      return;
    }
    if (formError) {
      setError(formError);
      return;
    }
    if (!canContinue) return;
    setError(undefined);
    setSheet("review");
  };

  const handlePinComplete = async (pin: string) => {
    if (isProcessing || !hasBankAccount || !nairaAccount) return;
    setIsProcessing(true);
    setPinError(false);
    setError(undefined);

    try {
      const res = await fetch("/api/v1/exchange/offramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cryptoAmount: cryptoNum,
          fiatAmount: quote.received,
          cryptoToken: token,
          asset,
          holderName: nairaAccount.accountName,
          accountNumber: nairaAccount.accountNumber,
          bankName: nairaAccount.bankName,
          pin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const msg = String(data?.error || "").toLowerCase();
      const wrongPin =
        res.status === 400 &&
        msg.includes("pin") &&
        !msg.includes("too many");

      if (!res.ok || data?.success === false) {
        if (wrongPin) {
          setPinError(true);
        } else {
          setSheet(null);
          setError(data?.error || "Conversion failed. Please try again.");
        }
        return;
      }

      invalidateClientBalances();
      setCreditedNaira(quote.received ?? 0);
      setSheet(null);
      setStage("done");
    } catch (err) {
      setSheet(null);
      setError(
        err instanceof Error
          ? err.message
          : "Conversion failed. Please try again.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  if (stage === "done") {
    return (
      <TransferSuccess
        back="/home"
        title={`Converted ${formatStable(cryptoNum)} ${token} to Naira`}
        amount={formatNaira(creditedNaira)}
        ctaLabel="Back to home"
        details={
          <DetailList>
            <DetailRow
              label="Converted"
              value={`${formatStable(cryptoNum)} ${token}`}
            />
            <DetailRow label="Network" value={CHAINS[chain]?.name ?? chain} />
            <DetailRow
              label="Destination"
              value={`${nairaAccount?.bankName ?? "Jumpa Naira"} · ${nairaAccount?.accountNumber ?? ""}`}
            />
            <DetailRow
              label="Estimated Naira"
              value={formatNaira(creditedNaira)}
              rule={false}
            />
          </DetailList>
        }
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <ScreenHeader back="/receive?rail=fiat" title="Convert to Naira" round />

      <div className="mt-4.5 flex items-center justify-between">
        <span className="text-sm leading-4 font-medium tracking-jumpa-snug text-jumpa-primary-950 uppercase">
          Network
        </span>
        <Select
          variant="pill"
          label="Network"
          value={chain}
          options={NETWORK_OPTIONS}
          onValueChange={handleChainChange}
        />
      </div>

      <div className="mt-4.5 flex flex-col gap-4 rounded-surface bg-jumpa-neutral-95 px-2.5 pt-3 pb-2.5">
        <div className="flex flex-col gap-1">
          <QuoteLeg
            label="You convert"
            symbol={token}
            balance={rawBalance}
            options={tokenOptions}
            onSymbolChange={handleTokenChange}
            onMax={
              availableNum > 0
                ? () => {
                    setError(undefined);
                    setAmount(String(availableNum));
                  }
                : undefined
            }
          >
            <input
              value={formatAmount(amount)}
              onChange={(event) => {
                setError(undefined);
                setAmount(sanitiseAmount(event.target.value));
              }}
              inputMode="decimal"
              aria-label={`Amount in ${token}`}
              placeholder="0"
              className={cn(
                AMOUNT_TEXT,
                "caret-jumpa-primary-600 outline-none",
              )}
            />
          </QuoteLeg>

          <QuoteLeg
            label="You receive (NGN)"
            symbol="NGN"
            balance={
              nairaAccount?.hasAccount
                ? String(nairaAccount.balance)
                : undefined
            }
            options={NAIRA_OPTION}
            onSymbolChange={() => {}}
            locked
          >
            <span
              className={cn(
                AMOUNT_TEXT,
                "transition-opacity duration-300",
                quote.loading && "opacity-40",
              )}
            >
              {quote.received === undefined
                ? "₦0.00"
                : formatNaira(quote.received)}
            </span>
          </QuoteLeg>
        </div>

        <span className="-mb-px block h-px w-full bg-jumpa-neutral-200" />

        <p className="flex items-center justify-between gap-3 px-2.5 text-[10px] leading-4 text-jumpa-black/50">
          <span>
            Rate{" "}
            <b className="font-bold text-jumpa-black">
              {quote.rate ? `1 ${token} = ${formatNaira(quote.rate)}` : "—"}
            </b>
          </span>
          <span>
            Fee <b className="font-bold text-jumpa-black">Included</b>
          </span>
        </p>
      </div>

      {formError ? (
        <div className="mt-3">
          <FieldError>{formError}</FieldError>
        </div>
      ) : null}

      {hasBankAccount && nairaAccount ? (
        <p className="mt-3 flex items-center justify-between gap-2 px-1 text-[11px] text-jumpa-ink-muted">
          <span>To</span>
          <span className="truncate font-medium text-jumpa-ink">
            {nairaAccount.bankName} · {nairaAccount.accountNumber}
          </span>
        </p>
      ) : (
        <div className="mt-3">
          <Notice
            tone="info"
            title="Create a Naira account first"
            actions={
              <NoticeAction href="/ngn-account">
                Create Naira account
              </NoticeAction>
            }
          >
            The Naira you convert is paid into your own Jumpa Naira account.
          </Notice>
        </div>
      )}

      <div className="mt-auto flex flex-col items-center gap-6 pt-6.75">
        <FieldError>{error}</FieldError>
        <Button
          variant={canContinue ? "gradient" : "softBrand"}
          size="lg"
          disabled={!canContinue}
          onClick={handleContinue}
        >
          Next
        </Button>
        <p className="text-center text-[8px] leading-2.5 text-jumpa-black">
          Your Naira balance will be updated within 1–5 mins
        </p>
      </div>

      {sheet === "review" ? (
        <ReviewSheet
          headline={quote.received ? formatNaira(quote.received) : "₦0.00"}
          headlineNote={`Converting ${formatStable(cryptoNum)} ${token} on ${CHAINS[chain]?.name ?? chain}`}
          onConfirm={() => setSheet("pin")}
          onClose={() => setSheet(null)}
        >
          <DetailList>
            <DetailRow
              label="You convert"
              value={`${formatStable(cryptoNum)} ${token}`}
            />
            <DetailRow label="Network" value={CHAINS[chain]?.name ?? chain} />
            <DetailRow
              label="Rate"
              value={
                quote.rate ? `1 ${token} = ${formatNaira(quote.rate)}` : "—"
              }
            />
            <DetailRow
              label="Destination"
              value={`${nairaAccount?.bankName ?? ""} · ${nairaAccount?.accountNumber ?? ""}`}
              rule={false}
            />
          </DetailList>
        </ReviewSheet>
      ) : null}

      {sheet === "pin" ? (
        <TransferPinSheet
          error={pinError}
          pending={isProcessing}
          pendingLabel="Converting to Naira…"
          onComplete={handlePinComplete}
          onClose={() => {
            if (!isProcessing) setSheet(null);
          }}
        />
      ) : null}
    </div>
  );
}
