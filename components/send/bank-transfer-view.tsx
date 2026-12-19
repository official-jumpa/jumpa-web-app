"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  type BankAccountItem,
  type BankForm,
  BankTransferForm,
  EMPTY_BANK_FORM,
  OFFRAMP_NETWORK_CONFIGS,
} from "@/components/send/bank-transfer-form";
import { AmountScreen } from "@/components/transfer/amount-screen";
import { DetailList, DetailRow } from "@/components/transfer/detail-list";
import { PairPill } from "@/components/transfer/pair-pill";
import { RecipientTag } from "@/components/transfer/recipient-tag";
import { ReviewSheet } from "@/components/transfer/review-sheet";
import { ScreenHeader } from "@/components/ui/screen-header";
import { TransferPinSheet } from "@/components/transfer/transfer-pin-sheet";
import { TransferSuccess } from "@/components/transfer/transfer-success";
import { ResultSheet } from "@/components/ui/result-sheet";
import { useOfframpAllowance } from "@/hooks/use-offramp-allowance";
import { useOfframpRate } from "@/hooks/use-offramp-rate";
import { getAssetLogo } from "@/lib/assets";
import {
  cashOutFeeRows,
  FEES_FROM_AMOUNT,
  nairaForTokens,
  planNairaCashOut,
  planTokenCashOut,
  tokensForNaira,
  UNLIMITED,
} from "@/lib/offramp-quote";
import { FIAT_DECIMALS } from "@/lib/token-amount";
import { COUNTRIES, titleCaseName } from "@/lib/transfer";
import { calculateNgnWithdrawalFee } from "@/lib/ngn-account";
import { invalidateClientBalances } from "@/lib/client-events";

type Stage = "form" | "amount" | "done";
type Sheet = "review" | "pin" | null;

/** Standard crypto amount chips (e.g. 25, 50, 100 USDC) */
const CRYPTO_CHIPS = [25, 50, 100] as const;
/** Standard fiat amount chips in Naira (e.g. 1k, 5k, 10k NGN) */
const FIAT_CHIPS = [1000, 5000, 10000] as const;
/** Shown when the reply can't be read: the transfer may still have gone through. */
const UNCONFIRMED =
  "We couldn't confirm this transfer. Check your transactions before trying again.";

export function BankTransferView({
  defaultCountry = "Nigeria",
  initialNetwork,
  initialAsset,
  initialBeneficiaries,
  withdrawalsPaused = false,
}: {
  defaultCountry?: string;
  initialNetwork?: string;
  initialAsset?: string;
  initialBeneficiaries?: BankAccountItem[];
  /** NGN_WITHDRAWALS_PAUSED: blocks Naira-balance withdrawals; crypto cash-outs stay open. */
  withdrawalsPaused?: boolean;
}) {
  const [stage, setStage] = useState<Stage>("form");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [pinError, setPinError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [offrampStatus, setOfframpStatus] = useState<"CONFIRMED" | "PENDING">("CONFIRMED");
  const [currencyMode, setCurrencyMode] = useState<"crypto" | "fiat">("crypto");
  const [offrampResultData, setOfframpResultData] = useState<{
    fiatAmount?: number;
    fiatCurrency?: string;
    cryptoAmount?: number | string;
    cryptoToken?: string;
  }>();

  const [form, setForm] = useState<BankForm>(() => {
    const net = initialNetwork || EMPTY_BANK_FORM.network;
    const ast =
      initialAsset ||
      (net === "Nigeria Bank" ? "NGN" : EMPTY_BANK_FORM.asset);
    return {
      ...EMPTY_BANK_FORM,
      country: defaultCountry,
      network: net,
      asset: ast,
    };
  });
  const [amount, setAmount] = useState("");

  const [cryptoBalance, setCryptoBalance] = useState<number>(0);
  const [ngnBalance, setNgnBalance] = useState<number>(0);

  const isFiatWithdrawal =
    form.network === "Nigeria Bank" || form.asset === "NGN";

  const country = COUNTRIES.find(
    (entry) =>
      entry.label.toLowerCase() === form.country.toLowerCase() ||
      entry.code.toLowerCase() === form.country.toLowerCase(),
  );
  const fiatCurrency = country?.currency ?? "NGN";
  const momo = form.destination === "momo";

  const selectedAsset = form.asset || (isFiatWithdrawal ? "NGN" : "USDC");
  const selectedNetwork = form.network || "Nigeria Bank";
  const rawSelectedChain =
    OFFRAMP_NETWORK_CONFIGS[selectedNetwork]?.chain || "base";
  const selectedChain =
    rawSelectedChain === "eth" ? "ethereum" : rawSelectedChain;
  const offrampAsset = isFiatWithdrawal
    ? undefined
    : `${selectedChain}:${selectedAsset.toLowerCase()}`;

  // Plain and after-fee rates, so the figures here match the payout.
  const rate = useOfframpRate(offrampAsset);
  const rates = rate.rates;
  // On-chain balance less the gas sponsor's fee; null until loaded or where no fee applies.
  const allowance = useOfframpAllowance(offrampAsset);

  // Fetch live NGN balance for FossaPay fiat withdrawals
  useEffect(() => {
    let isMounted = true;
    async function loadNgnBalance() {
      try {
        const res = await fetch("/api/v1/ngn-account");
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted && data.hasAccount && data.balance) {
          setNgnBalance(data.balance.availableBalance || 0);
        }
      } catch {
        // keep fallback
      }
    }
    loadNgnBalance();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch live balance for the selected asset
  useEffect(() => {
    if (isFiatWithdrawal) return;
    let isMounted = true;
    async function loadBalance() {
      try {
        const res = await fetch("/api/v1/wallet?fields=balance");
        if (!res.ok) return;
        const json = await res.json();
        const data = json.data;
        if (!isMounted) return;

        if (Array.isArray(data.tokens)) {
          const matchedToken = data.tokens.find(
            (t: any) =>
              t.symbol?.toUpperCase() === selectedAsset.toUpperCase() &&
              (!t.network ||
                t.network.toLowerCase().includes(selectedChain.toLowerCase()) ||
                (selectedChain === "ethereum" &&
                  (t.network.toLowerCase().includes("eth") ||
                    t.network.toLowerCase().includes("mainnet")))),
          );
          if (matchedToken) {
            setCryptoBalance(parseFloat(matchedToken.balance) || 0);
            return;
          }
          const anyToken = data.tokens.find(
            (t: any) => t.symbol?.toUpperCase() === selectedAsset.toUpperCase(),
          );
          if (anyToken) {
            setCryptoBalance(parseFloat(anyToken.balance) || 0);
            return;
          }
        }
        if (data.totalUsd) {
          setCryptoBalance(parseFloat(data.totalUsd) || 0);
        }
      } catch {
        // keep fallback
      }
    }
    loadBalance();
    return () => {
      isMounted = false;
    };
  }, [selectedAsset, selectedChain, isFiatWithdrawal]);

  const rawTypedNumber = parseFloat(amount) || 0;

  const isInternal = Boolean(form.isInternal);
  const fiatFee = isFiatWithdrawal
    ? isInternal
      ? 0
      : calculateNgnWithdrawalFee(rawTypedNumber)
    : 0;
  const fiatTotalDebit = isFiatWithdrawal ? rawTypedNumber + fiatFee : 0;

  // Calculate maximum spendable Naira reserving the correct tier fee for external payouts
  const calculateMaxSpendableNgn = (
    balance: number,
    isInternalAcc: boolean,
  ): number => {
    if (balance <= 0) return 0;
    if (isInternalAcc) return balance;
    const feeCandidate = calculateNgnWithdrawalFee(balance);
    const candidate = balance - feeCandidate;
    if (candidate <= 0) return 0;
    const actualFee = calculateNgnWithdrawalFee(candidate);
    return Math.max(0, balance - actualFee);
  };

  const tokenBalance = allowance?.balance ?? cryptoBalance;
  const networkFee = allowance?.fee ?? 0;
  const spendableCrypto = allowance?.max ?? cryptoBalance;

  // Fees go on top. Where the balance can't cover them, a token amount sends all
  // it can with the fees out of the amount; a naira amount stays exact and is capped.
  const plan =
    isFiatWithdrawal || !rates
      ? null
      : currencyMode === "crypto"
        ? planTokenCashOut(rawTypedNumber, rates, {
            balance: tokenBalance,
            spendable: spendableCrypto,
          })
        : planNairaCashOut(rawTypedNumber, rates, spendableCrypto);
  // The same figures without the balance, so an amount over it still shows its price.
  const priced =
    plan ??
    (isFiatWithdrawal || !rates
      ? null
      : currencyMode === "crypto"
        ? planTokenCashOut(rawTypedNumber, rates, UNLIMITED)
        : planNairaCashOut(rawTypedNumber, rates, UNLIMITED.spendable));

  // Tokens paid to the provider and the naira the bank gets; zero until the rate is in.
  const numCryptoAmount = priced?.send ?? 0;
  const targetFiatAmount = priced?.bankGets ?? 0;

  const rateLabel = rates
    ? `1 ${selectedAsset} ≈ ₦${rates.plain.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
    : "—";

      // balance and asset
  const displayBalance = isFiatWithdrawal
    ? `₦${ngnBalance.toLocaleString()}`
    : `${tokenBalance.toFixed(2)} ${selectedAsset}`;

  // Undefined for a cash-out until the rate is in: there is no naira ceiling to show yet.
  const maxFiatSpendable = isFiatWithdrawal
    ? calculateMaxSpendableNgn(ngnBalance, isInternal)
    : rates
      ? nairaForTokens(spendableCrypto, rates.net)
      : undefined;
  // Proceed waits for the rate, since every figure on the review comes from it.
  const rateBlocked = isFiatWithdrawal
    ? undefined
    : rate.loading
      ? "Getting the latest rate. One moment."
      : rate.error;

  // MAX is the whole balance: fees it can't cover come out of the amount.
  const maxCryptoAmount = spendableCrypto > 0 ? tokenBalance : 0;
  const hasFees = networkFee > 0 || Boolean(rates?.feeIncluded);
  const lowBalanceError =
    currencyMode === "crypto"
      ? networkFee > 0 && spendableCrypto <= 0
        ? `Insufficient balance. The ${networkFee} ${selectedAsset} network fee is more than your balance.`
        : undefined
      : hasFees && maxFiatSpendable !== undefined
        ? `Insufficient balance. Fees are added to this cash-out, so you can send up to ₦${maxFiatSpendable.toLocaleString()}.`
        : undefined;

  const feeRows = isFiatWithdrawal
    ? []
    : cashOutFeeRows(priced, networkFee, selectedAsset);
  // Said under the headline, so fees taken from the amount are never a surprise.
  const fromAmountNote = plan?.feesFromAmount ? ` · ${FEES_FROM_AMOUNT}` : "";

  // Smooth mode toggle with live conversion
  const handleCurrencyModeChange = (newMode: "crypto" | "fiat") => {
    if (newMode === currencyMode || isFiatWithdrawal) return;
    if (!amount || parseFloat(amount) === 0) {
      setCurrencyMode(newMode);
      return;
    }
    // Naira: what the bank was shown getting. Tokens: the amount before fees, so a
    // round trip lands on the same naira. Cleared while there is no rate.
    const converted =
      newMode === "fiat"
        ? targetFiatAmount
        : rates
          ? tokensForNaira(rawTypedNumber, rates.plain)
          : 0;
    setAmount(converted > 0 ? String(converted) : "");
    setCurrencyMode(newMode);
  };

  const currencyOptions = isFiatWithdrawal
    ? [{ value: "fiat" as const, label: "NGN (₦)" }]
    : [
        { value: "crypto" as const, label: selectedAsset },
        { value: "fiat" as const, label: "NGN (₦)" },
      ];

  const rows = isFiatWithdrawal
    ? [
        { label: "Recipient", value: form.name || "—" },
        { label: "To", value: `${form.bank} - ${form.account}` },
        {
          label: "Amount",
          value: `₦${rawTypedNumber.toLocaleString()}`,
        },
        ...(!isInternal && fiatFee > 0
          ? [{ label: "Fee", value: `₦${fiatFee}` }]
          : []),
        ...(form.note ? [{ label: "Narration", value: form.note }] : []),
      ]
    : momo
      ? [
          { label: "Recipient", value: form.name || "—" },
          { label: "To", value: `${form.network} - ${form.phone}` },
          {
            label: "Amount",
            value:
              currencyMode === "fiat"
                ? `₦${targetFiatAmount.toLocaleString()} ${fiatCurrency}`
                : `${rawTypedNumber} ${selectedAsset}`,
          },
          ...feeRows,
        ]
      : [
          { label: "Recipient", value: form.name || "—" },
          { label: "To", value: `${form.bank} - ${form.account}` },
          {
            label: "You receive",
            value: `₦${targetFiatAmount.toLocaleString()} ${fiatCurrency}`,
          },
          { label: "Rate", value: rateLabel },
          ...feeRows,
          ...(form.routing ? [{ label: "Routing", value: form.routing }] : []),
          ...(form.note ? [{ label: "Narration", value: form.note }] : []),
        ];

  const details = (
    <DetailList>
      {rows.map((row, index) => (
        <DetailRow
          key={row.label}
          label={row.label}
          value={row.value}
          rule={index < rows.length - 1}
        />
      ))}
    </DetailList>
  );

  const handlePinSubmit = async (pin: string) => {
    setIsSubmitting(true);
    setPinError(false);

    if (isFiatWithdrawal) {
      try {
        const res = await fetch("/api/v1/ngn-account/withdraw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: rawTypedNumber,
            accountNumber: form.account.trim(),
            bankName: form.bank.trim(),
            accountName: form.name.trim(),
            pin,
            narration: form.note || undefined,
          }),
        });

        const data = await res.json().catch(() => null);
        if (!data) {
          setErrorMessage(UNCONFIRMED);
          setSheet(null);
          return;
        }

        if (!res.ok || !data.success) {
          if (res.status === 401 && data.error?.toLowerCase().includes("pin")) {
            setPinError(true);
          } else {
            setErrorMessage(data.error || "Failed to process bank withdrawal.");
            setSheet(null);
          }
          return;
        }

        setSheet(null);
        // Instantly notify components and clear cached balances
        invalidateClientBalances();
        setOfframpResultData({
          fiatAmount: rawTypedNumber,
          fiatCurrency: "NGN",
        });
        setStage("done");
      } catch {
        setErrorMessage(UNCONFIRMED);
        setSheet(null);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Crypto offramp execution via Switch
    const assetKey = `${selectedChain}:${selectedAsset.toLowerCase()}`;
    // The review only opens with a plan; this covers one that went away under it.
    if (!plan) {
      setErrorMessage("Check the amount and try again.");
      setSheet(null);
      setIsSubmitting(false);
      return;
    }

    try {
      const res = await fetch("/api/v1/exchange/offramp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cryptoAmount: plan.send,
          fiatAmount: plan.bankGets,
          cryptoToken: selectedAsset,
          asset: assetKey,
          holderName: form.name.trim(),
          accountNumber: form.account.trim(),
          bankName: form.bank.trim(),
          pin,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!data) {
        setErrorMessage(UNCONFIRMED);
        setSheet(null);
        return;
      }

      if (!res.ok || !data.success) {
        if (res.status === 401 && data.error?.toLowerCase().includes("pin")) {
          setPinError(true);
        } else {
          setErrorMessage(data.error || "Failed to process bank transfer.");
          setSheet(null);
        }
        return;
      }

      setSheet(null);
      // Instantly notify components and clear cached balances
      invalidateClientBalances();
      // Preserve PENDING status so the success screen can show the right message
      setOfframpStatus(data.status === "PENDING" ? "PENDING" : "CONFIRMED");
      setOfframpResultData({
        fiatAmount: data.fiatAmount,
        fiatCurrency: data.fiatCurrency || "NGN",
        cryptoAmount: data.cryptoAmount,
        cryptoToken: data.cryptoToken,
      });
      setStage("done");
    } catch {
      setErrorMessage(UNCONFIRMED);
      setSheet(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (stage === "done") {
    const isPending = offrampStatus === "PENDING";
    const finalFiat = offrampResultData?.fiatAmount ?? targetFiatAmount;
    const finalCrypto = offrampResultData?.cryptoAmount ?? numCryptoAmount;

    return (
      <TransferSuccess
        back="/home"
        receiptRows={rows}
        title={isPending ? "Transfer Submitted" : "Payment Successful"}
        // Show the actual net payout amount credited to user's bank
        amount={
          isFiatWithdrawal
            ? `₦${(offrampResultData?.fiatAmount ?? rawTypedNumber).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : `₦${Number(finalFiat).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        }
        subAmount={
          isFiatWithdrawal
            ? undefined
            : `≈ ${finalCrypto} ${offrampResultData?.cryptoToken || selectedAsset}`
        }
        note={
          isPending ? (
            <>
              Your transfer is pending and being processed. Your money will arrive at{" "}
              <b className="font-bold">
                {form.name || (momo ? form.network : form.bank)}
              </b>{" "}
              shortly
            </>
          ) : (
            <>
              Your money is on its way to{" "}
              <b className="font-bold">
                {form.name || (momo ? form.network : form.bank)}
              </b>
            </>
          )
        }
        details={details}
      />
    );
  }

  if (stage === "amount") {
    const rateSubtitle = isFiatWithdrawal
      ? isInternal
        ? "₦0 fee"
        : rawTypedNumber > 0
          ? `Fee: ₦${fiatFee}`
          : "Standard bank transfer fee applies"
      : !rates
        ? rate.loading
          ? "Getting rate…"
          : "Rate unavailable"
        : // The conversion once there is an amount, else the rate; both don't fit beside the balance.
          currencyMode === "crypto"
          ? numCryptoAmount > 0
            ? `≈ ₦${targetFiatAmount.toLocaleString()}`
            : rateLabel
          : targetFiatAmount > 0
            ? `≈ ${numCryptoAmount} ${selectedAsset}`
            : rateLabel;
    // Naira mode prices the balance, so there is no ceiling to check before the rate is in.
    const fiatModeWithoutRate =
      !isFiatWithdrawal && currencyMode === "fiat" && !rates;

    return (
      <>
        <AmountScreen
          recipient={
            momo ? (
              <RecipientTag primary={form.phone} secondary={form.network} />
            ) : (
              <span className="truncate rounded-pill bg-jumpa-neutral-95 px-3 py-1 text-[10px] leading-4 font-medium text-jumpa-neutral-500">
                {form.bank} - {form.account}
              </span>
            )
          }
          onClose={() => setStage("form")}
          amount={amount}
          symbol={isFiatWithdrawal ? "NGN" : selectedAsset}
          balance={
            isFiatWithdrawal
              ? `₦${ngnBalance.toLocaleString()}`
              : currencyMode === "fiat" && maxFiatSpendable !== undefined
                ? `₦${maxFiatSpendable.toLocaleString()}`
                : displayBalance
          }
          maxAmount={
            isFiatWithdrawal
              ? maxFiatSpendable
              : currencyMode === "crypto"
                ? maxCryptoAmount
                : maxFiatSpendable
          }
          checkBalance={!fiatModeWithoutRate}
          lowBalanceError={isFiatWithdrawal ? undefined : lowBalanceError}
          blocked={rateBlocked}
          onBlocked={rate.error ? rate.retry : undefined}
          inputPrefix={
            isFiatWithdrawal || currencyMode === "fiat" ? "₦" : undefined
          }
          // Naira is what is being typed in fiat mode, so the field's precision
          // follows the currency on screen rather than the token being sent.
          decimals={
            isFiatWithdrawal || currencyMode === "fiat"
              ? FIAT_DECIMALS
              : undefined
          }
          rate={rateSubtitle}
          chips={isFiatWithdrawal ? FIAT_CHIPS : currencyMode === "crypto" ? CRYPTO_CHIPS : FIAT_CHIPS}
          chipUnit={
            isFiatWithdrawal ? "₦" : currencyMode === "crypto" ? selectedAsset : "₦"
          }
          currencyMode={isFiatWithdrawal ? "fiat" : currencyMode}
          currencyOptions={currencyOptions}
          onCurrencyModeChange={handleCurrencyModeChange}
          onAmountChange={setAmount}
          onReview={() => setSheet("review")}
        />

        {sheet === "review" ? (
          <ReviewSheet
            summary={
              <div className="flex items-center justify-between gap-3">
                <PairPill
                  left="Sending"
                  right={isFiatWithdrawal ? "NGN" : selectedAsset}
                  media={
                    <Image
                      src={
                        isFiatWithdrawal
                          ? "/images/usd/ngncoin.svg"
                          : getAssetLogo(selectedAsset)
                      }
                      alt=""
                      width={20}
                      height={20}
                      className="size-5 rounded-full object-contain"
                    />
                  }
                />
                <RecipientTag
                  primary={momo ? form.phone : form.account}
                  secondary={
                    momo
                      ? `${form.network} - ${form.name}`
                      : `${form.bank} - ${form.name}`
                  }
                  align="right"
                />
              </div>
            }
            // The figure the user typed leads; the conversion is its own line
            // rather than a parenthetical crammed into the 32px headline.
            headline={
              isFiatWithdrawal || currencyMode === "fiat"
                ? `₦${rawTypedNumber.toLocaleString()}`
                : `${rawTypedNumber} ${selectedAsset}`
            }
            headlineNote={
              isFiatWithdrawal
                ? undefined
                : currencyMode === "fiat"
                  ? `≈ ${numCryptoAmount} ${selectedAsset}`
                  : `≈ ₦${targetFiatAmount.toLocaleString()}${fromAmountNote}`
            }
            onConfirm={() => setSheet("pin")}
            onClose={() => setSheet(null)}
          >
            {details}
          </ReviewSheet>
        ) : null}

        {sheet === "pin" ? (
          <TransferPinSheet
            error={pinError}
            pending={isSubmitting}
            onRetry={() => setPinError(false)}
            onClose={() => setSheet("review")}
            onComplete={handlePinSubmit}
          />
        ) : null}

        {errorMessage ? (
          <ResultSheet
            title="Transfer Failed"
            message={errorMessage}
            onClose={() => setErrorMessage(undefined)}
          />
        ) : null}
      </>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <ScreenHeader back="/home" title="Bank transfer" round />
      <BankTransferForm
        form={form}
        defaultCountry={defaultCountry}
        initialBeneficiaries={initialBeneficiaries}
        paused={withdrawalsPaused && isFiatWithdrawal}
        onChange={setForm}
        onPickRecent={(account) =>
          setForm({
            ...form,
            destination: "bank",
            country: account.country || "Nigeria",
            account: account.number,
            bank: account.bank,
            name: titleCaseName(account.name),
          })
        }
        onContinue={() => setStage("amount")}
      />
    </div>
  );
}
