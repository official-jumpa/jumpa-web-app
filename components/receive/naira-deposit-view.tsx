"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RampNotes } from "@/components/chat/ramp-parts";
import { BankTicket } from "@/components/receive/bank-ticket";
import { DepositStatus } from "@/components/receive/deposit-status";
import {
  type NairaAccountSummary,
  NairaBankDetailsCard,
} from "@/components/receive/naira-bank-details-card";
import { DetailList, DetailRow } from "@/components/transfer/detail-list";
import { assetOptions, QuoteLeg } from "@/components/transfer/quote-leg";
import { ReviewSheet } from "@/components/transfer/review-sheet";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Notice, NoticeAction } from "@/components/ui/notice";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Select, type SelectOption } from "@/components/ui/select";
import { useDepositState } from "@/hooks/use-deposit-state";
import { useOnrampQuote } from "@/hooks/use-onramp-quote";
import { CHAINS } from "@/lib/blockchain";
import { invalidateClientBalances } from "@/lib/client-events";
import { cn } from "@/lib/cn";
import { FLAGS } from "@/lib/flags";
import {
  formatNaira,
  formatStable,
  NAIRA_TOKENS,
  type NairaToken,
  ONRAMP_CHAINS,
  ONRAMP_SOON_CHAINS,
  type OnrampOrder,
  onrampMinMessage,
} from "@/lib/naira-deposit";
import { calculateNgnWithdrawalFee } from "@/lib/ngn-account";
import { formatAmount, sanitiseAmount } from "@/lib/transfer";

type Stage = "form" | "pay" | "status";
type Sheet = "review" | "pin" | "fund" | null;

/** The user's receiving address on each chain, as `/api/v1/wallet` names them. */
export type WalletAddresses = Partial<
  Record<"eth" | "base" | "sol" | "xlm" | "trx", string>
>;

const TOKEN_OPTIONS = assetOptions(NAIRA_TOKENS);
const NAIRA_OPTION: SelectOption[] = [
  { value: "NGN", label: "NGN", icon: FLAGS.NG },
];

const CHAIN_LOGO: Record<string, string> = {
  stellar: "/coins/xlm.webp",
  base: "/coins/base.webp",
  solana: "/coins/sol.webp",
  ethereum: "/coins/eth.webp",
  tron: "/coins/trx.webp",
};

function networkOptions(token: NairaToken): SelectOption[] {
  return [
    ...ONRAMP_CHAINS[token].map((id) => ({
      value: id,
      label: CHAINS[id]?.name ?? id,
      icon: CHAIN_LOGO[id],
    })),
    ...ONRAMP_SOON_CHAINS.map((id) => ({
      value: id,
      label: CHAINS[id]?.name ?? id,
      caption: "Coming soon",
      icon: CHAIN_LOGO[id],
      disabled: true,
    })),
  ];
}

function addressOn(
  chain: string,
  addresses: WalletAddresses,
): string | undefined {
  const key = (CHAINS[chain] as { walletKey?: keyof WalletAddresses })
    ?.walletKey;
  return key ? addresses[key] : undefined;
}

const AMOUNT_TEXT =
  "w-full min-w-0 bg-transparent text-base leading-4 font-medium";

/**
 * Convert Naira to Crypto:
 * - Default (when user has an active NGN account & withdrawals aren't paused):
 *   debits the user's Aella Naira balance (fiatAmount + Aella fee) after Review + PIN,
 *   so the user never sees a one-off Switch checkout account.
 * - If balance is insufficient: offers a sheet with the user's own permanent Naira
 *   bank details to fund from any bank, plus an optional direct external-bank fallback.
 * - If NGN_WITHDRAWALS_PAUSED is on (or no Aella account): falls back to the external
 *   bank Switch checkout flow automatically.
 */
export function NairaDepositView({
  initialToken,
  addresses,
  balances,
  nairaBalance,
  nairaAccount,
  withdrawalsPaused = false,
}: {
  initialToken: NairaToken;
  addresses: WalletAddresses;
  /** Plain token amounts the user already holds, for the receive leg. */
  balances: Record<NairaToken, string>;
  /** Legacy numeric balance prop (superseded by `nairaAccount.balance` when provided). */
  nairaBalance?: number;
  /** The user's Aella Naira virtual account details + balance. */
  nairaAccount?: NairaAccountSummary | null;
  /** When true, bypasses Aella payout and falls back to external-bank Switch checkout. */
  withdrawalsPaused?: boolean;
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("form");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [token, setToken] = useState<NairaToken>(initialToken);
  const [chain, setChain] = useState(ONRAMP_CHAINS[initialToken][0]);
  const [amount, setAmount] = useState("");
  const [order, setOrder] = useState<OnrampOrder | null>(null);
  const [placing, setPlacing] = useState(false);
  const [pinError, setPinError] = useState(false);
  const [error, setError] = useState<string>();

  const hasAellaAccount = Boolean(
    nairaAccount?.hasAccount && nairaAccount.accountNumber,
  );
  const availableNaira = nairaAccount?.hasAccount
    ? nairaAccount.balance
    : (nairaBalance ?? 0);
  const useAellaMode = hasAellaAccount && !withdrawalsPaused;

  const naira = Number(amount) || 0;
  const roundedNaira = Math.round(naira);
  const aellaFee =
    useAellaMode && roundedNaira > 0
      ? calculateNgnWithdrawalFee(roundedNaira)
      : 0;
  const totalDebit = roundedNaira + aellaFee;
  const insufficientNaira =
    useAellaMode && roundedNaira > 0 && totalDebit > availableNaira;
  const shortfall = totalDebit - availableNaira;

  const asset = `${chain}:${token.toLowerCase()}`;
  const quote = useOnrampQuote(naira, asset);
  const locked = stage !== "form";
  const deposit = useDepositState(order?.reference);

  const changeToken = (next: string) => {
    const picked = next as NairaToken;
    setToken(picked);
    if (!ONRAMP_CHAINS[picked].includes(chain)) {
      setChain(ONRAMP_CHAINS[picked][0]);
    }
  };

  /** External bank flow (used when withdrawals are paused, no NGN account, or user taps external fallback). */
  const placeExternalOrder = async () => {
    const walletAddress = addressOn(chain, addresses);
    if (!walletAddress) {
      setError(
        "We couldn't find your wallet on this network. Pick another one.",
      );
      return;
    }
    setPlacing(true);
    setError(undefined);
    try {
      const res = await fetch("/api/v1/exchange/onramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fiatAmount: roundedNaira,
          cryptoToken: token,
          asset,
          walletAddress,
          payFrom: "external",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Couldn't start the deposit. Try again.");
      }
      setOrder(data);
      setAmount(String(data.fiatAmount));
      setStage("pay");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't start the deposit. Try again.",
      );
    } finally {
      setPlacing(false);
    }
  };

  /** Direct Aella wallet payment after PIN confirmation. */
  const handlePinComplete = async (pin: string) => {
    if (placing) return;
    const walletAddress = addressOn(chain, addresses);
    if (!walletAddress) {
      setSheet(null);
      setError(
        "We couldn't find your wallet on this network. Pick another one.",
      );
      return;
    }

    setPlacing(true);
    setPinError(false);
    setError(undefined);
    try {
      const res = await fetch("/api/v1/exchange/onramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fiatAmount: roundedNaira,
          cryptoToken: token,
          asset,
          walletAddress,
          payFrom: "aella",
          pin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      const wrongPin =
        data?.code === "INVALID_PIN" ||
        (res.status === 400 &&
          String(data?.error || "")
            .toLowerCase()
            .includes("pin") &&
          !String(data?.error || "")
            .toLowerCase()
            .includes("too many"));

      if (!res.ok || !data.success) {
        if (wrongPin) {
          setPinError(true);
          return;
        }
        setSheet(null);
        setError(data.error || "Conversion failed. Please try again.");
        return;
      }

      invalidateClientBalances();
      setOrder(data);
      setAmount(String(data.fiatAmount));
      setSheet(null);
      setStage("status");
    } catch (err) {
      setSheet(null);
      setError(
        err instanceof Error
          ? err.message
          : "Conversion failed. Please try again.",
      );
    } finally {
      setPlacing(false);
    }
  };

  const restart = () => {
    setOrder(null);
    setStage("form");
  };

  /** Re-reads the Naira balance on the way out, so a transfer that landed lifts the block. */
  const closeFundSheet = () => {
    setSheet(null);
    router.refresh();
  };

  if (order && (stage === "status" || deposit !== "awaiting")) {
    return (
      <DepositStatus
        order={order}
        token={token}
        state={deposit}
        onBack={
          deposit === "awaiting" && stage === "pay"
            ? () => setStage("pay")
            : undefined
        }
        onRetry={restart}
      />
    );
  }

  const received =
    locked && order ? Number(order.cryptoAmount) : quote.received;
  const minFiat = quote.minFiat;
  const belowMin =
    minFiat !== undefined && roundedNaira > 0 && roundedNaira < minFiat;
  const formError =
    quote.error ?? (belowMin ? onrampMinMessage(minFiat) : undefined);

  const canContinueExternal =
    roundedNaira > 0 &&
    !quote.loading &&
    !formError &&
    quote.received !== undefined;
  const canContinueAella = canContinueExternal && !insufficientNaira;

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <ScreenHeader
        back="/receive?rail=crypto"
        onBack={locked ? restart : undefined}
        title="Convert Naira to Crypto"
        round
      />

      <div className="mt-4.5 flex items-center justify-between">
        <span className="text-sm leading-4 font-medium tracking-jumpa-snug text-jumpa-primary-950 uppercase">
          Network
        </span>
        <Select
          variant="pill"
          label="Deposit network"
          value={chain}
          options={networkOptions(token)}
          onValueChange={setChain}
          disabled={locked}
        />
      </div>

      <div className="mt-4.5 flex flex-col gap-4 rounded-surface bg-jumpa-neutral-95 px-2.5 pt-3 pb-2.5">
        <div className="flex flex-col gap-1">
          <QuoteLeg
            label="You send"
            symbol="NGN"
            balance={
              hasAellaAccount || nairaBalance !== undefined
                ? String(availableNaira)
                : undefined
            }
            options={NAIRA_OPTION}
            onSymbolChange={() => {}}
            locked
          >
            <input
              value={formatAmount(amount)}
              readOnly={locked}
              onChange={(event) => {
                setError(undefined);
                setAmount(sanitiseAmount(event.target.value));
              }}
              inputMode="decimal"
              aria-label="Amount in naira"
              placeholder="0"
              className={cn(
                AMOUNT_TEXT,
                insufficientNaira && !locked
                  ? "text-jumpa-danger-400"
                  : "text-jumpa-black",
                "caret-jumpa-primary-600 outline-none",
              )}
            />
          </QuoteLeg>

          <QuoteLeg
            label={`You receive (${token})`}
            symbol={token}
            balance={balances[token]}
            options={TOKEN_OPTIONS}
            onSymbolChange={changeToken}
            locked={locked}
          >
            <span
              className={cn(
                AMOUNT_TEXT,
                "text-jumpa-black transition-opacity duration-300",
                quote.loading && !locked && "opacity-40",
              )}
            >
              {received === undefined ? "0.00" : formatStable(received)}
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
            Fee{" "}
            <b className="font-bold text-jumpa-black">
              {useAellaMode
                ? aellaFee > 0
                  ? formatNaira(aellaFee)
                  : "₦25+"
                : "Included"}
            </b>
          </span>
        </p>
      </div>

      {formError && !locked ? (
        <div className="mt-3">
          <FieldError>{formError}</FieldError>
        </div>
      ) : null}

      {/* Short on Naira: fund the account, or pay this one order from another bank. */}
      {!locked && !formError && insufficientNaira ? (
        <div className="mt-3">
          <Notice
            title={`You're ${formatNaira(shortfall)} short`}
            actions={
              <>
                <NoticeAction onClick={() => setSheet("fund")}>
                  Fund Naira account
                </NoticeAction>
                {canContinueExternal ? (
                  <NoticeAction
                    variant="quiet"
                    disabled={placing}
                    onClick={placeExternalOrder}
                  >
                    {placing ? "Getting account…" : "Pay from another bank"}
                  </NoticeAction>
                ) : null}
              </>
            }
          >
            This needs <b>{formatNaira(totalDebit)}</b> with the{" "}
            {formatNaira(aellaFee)} fee, and your Naira balance is{" "}
            <b>{formatNaira(availableNaira)}</b>.
          </Notice>
        </div>
      ) : null}

      {locked && order ? (
        <div className="mt-8.5 flex animate-rise flex-col gap-3">
          <BankTicket order={order} />
          {order.notes?.length ? <RampNotes notes={order.notes} /> : null}
        </div>
      ) : null}

      <div className="mt-auto flex flex-col items-center gap-6 pt-6.75">
        <FieldError>{error}</FieldError>
        {locked ? (
          <Button
            variant="gradient"
            size="lg"
            onClick={() => setStage("status")}
          >
            I&rsquo;ve sent the money
          </Button>
        ) : useAellaMode ? (
          <Button
            variant={canContinueAella && !placing ? "gradient" : "softBrand"}
            size="lg"
            disabled={!canContinueAella || placing}
            onClick={() => {
              setError(undefined);
              setSheet("review");
            }}
          >
            Next
          </Button>
        ) : (
          <Button
            variant={canContinueExternal && !placing ? "gradient" : "softBrand"}
            size="lg"
            disabled={!canContinueExternal || placing}
            onClick={placeExternalOrder}
          >
            {placing ? "Getting account…" : "Next"}
          </Button>
        )}
        <p className="text-center text-[8px] leading-2.5 text-jumpa-black">
          Your balance will be updated within 1–5 mins
        </p>
      </div>

      {/* Review sheet for direct Aella payment */}
      {sheet === "review" ? (
        <ReviewSheet
          headline={
            received !== undefined
              ? `${formatStable(received)} ${token}`
              : `0.00 ${token}`
          }
          headlineNote={`Total debit ${formatNaira(totalDebit)} from your Naira wallet`}
          onConfirm={() => setSheet("pin")}
          onClose={() => setSheet(null)}
        >
          <DetailList>
            <DetailRow label="Paying from" value="Jumpa Naira Account" />
            <DetailRow label="Amount" value={formatNaira(roundedNaira)} />
            <DetailRow label="Transfer fee" value={formatNaira(aellaFee)} />
            <DetailRow label="Total debit" value={formatNaira(totalDebit)} />
            <DetailRow label="Network" value={CHAINS[chain]?.name ?? chain} />
            <DetailRow
              label="You receive"
              value={
                received !== undefined
                  ? `${formatStable(received)} ${token}`
                  : "—"
              }
              rule={false}
            />
          </DetailList>
        </ReviewSheet>
      ) : null}

      {/* PIN sheet for direct Aella payment */}
      {sheet === "pin" ? (
        <TransferPinSheet
          error={pinError}
          pending={placing}
          pendingLabel="Processing conversion…"
          onComplete={handlePinComplete}
          onClose={() => {
            if (!placing) setSheet(null);
          }}
        />
      ) : null}

      {/* The user's own Naira account, to top up from any bank. */}
      {sheet === "fund" ? (
        <BottomSheet onClose={closeFundSheet}>
          <div className="flex flex-col gap-4 pb-2">
            <div className="flex flex-col gap-1.5 text-center">
              <h2 className="pt-1 text-base leading-5 font-semibold text-jumpa-black">
                Fund your Naira account
              </h2>
              {insufficientNaira ? (
                <p className="text-xs leading-4.5 text-jumpa-ink-muted">
                  Send at least{" "}
                  <b className="font-semibold text-jumpa-ink">
                    {formatNaira(shortfall)}
                  </b>{" "}
                  to cover this conversion.
                </p>
              ) : null}
            </div>
            <NairaBankDetailsCard account={nairaAccount} />
            <Button variant="softPrimary" size="lg" onClick={closeFundSheet}>
              Done
            </Button>
          </div>
        </BottomSheet>
      ) : null}
    </div>
  );
}
