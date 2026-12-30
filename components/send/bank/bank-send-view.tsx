"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BankSendSuccess } from "@/components/send/bank/bank-send-success";
import { BankSheet } from "@/components/send/bank/bank-sheet";
import { SavedBanksSheet } from "@/components/send/bank/saved-banks-sheet";
import { AssetSheet } from "@/components/send/flow/asset-sheet";
import { BankLogo } from "@/components/send/flow/bank-logo";
import { CoinMark } from "@/components/send/flow/coin-mark";
import { FieldStatus } from "@/components/send/flow/field-status";
import { NetworkSheet } from "@/components/send/flow/network-sheet";
import { PasteField } from "@/components/send/flow/paste-field";
import { PickerField } from "@/components/send/flow/picker-field";
import { type EntryTab, SendEntry } from "@/components/send/flow/send-entry";
import { SendForm } from "@/components/send/flow/send-form";
import { SendSheet } from "@/components/send/flow/send-sheet";
import { WithdrawalsPausedNote } from "@/components/send/withdrawals-paused-note";
import { useGoBack } from "@/components/ui/back-link";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { type KnownAccount, useAccountName } from "@/hooks/use-account-name";
import { useBankPayout } from "@/hooks/use-bank-payout";
import { type PayoutUnit, useBankQuote } from "@/hooks/use-bank-quote";
import { useSavedRecipients } from "@/hooks/use-saved-recipients";
import { getAssetLogo } from "@/lib/assets";
import { bankLabel } from "@/lib/bank-logos";
import { loadBankNames, matchBank } from "@/lib/bank-names";
import {
  type BankForm,
  bankFormErrors,
  initialBankForm,
  NAIRA_NETWORK,
  PAYOUT_ASSETS,
  payoutNetworksFor,
  withPayoutAsset,
} from "@/lib/bank-payout";
import { type BankPrefill, takeBankPrefill } from "@/lib/bank-prefill";
import { networkLabel, sendOptionIcon } from "@/lib/send-assets";
import { titleCaseName } from "@/lib/transfer";
import { digitsOf, revealFirstError } from "@/lib/validation";

type Picker = "asset" | "bank" | "network" | "saved" | null;

/** Longest account number any supported bank uses. */
const ACCOUNT_NUMBER_MAX = 10;

/** How `network` spells a bank; empty when nothing clearly matches, so the sender picks it. */
const bankOn = async (network: string, bank: string) =>
  bank
    ? (matchBank(bank, await loadBankNames(network).catch(() => [])) ?? "")
    : "";

/** Pay a bank account: typed in or scanned, from the Naira balance or a stablecoin. */
export function BankSendView({
  initialTab,
  initialNetwork,
  initialAsset,
  withdrawalsPaused = false,
}: {
  /** The home QR button opens this on the scanner. */
  initialTab?: EntryTab;
  initialNetwork?: string;
  initialAsset?: string;
  /** Blocks paying from the Naira balance; cashing out crypto stays open. */
  withdrawalsPaused?: boolean;
}) {
  const goBack = useGoBack("/home");
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(() =>
    initialBankForm(initialNetwork, initialAsset),
  );
  const [known, setKnown] = useState<KnownAccount | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<PayoutUnit>("token");

  const { network, asset } = form;
  const lookup = useAccountName(form.account, form.bank, known);
  const name = lookup.name ?? "";
  const quote = useBankQuote({ form, lookup, amount, unit });
  const payout = useBankPayout({ form, name, quote });
  const saved = useSavedRecipients("bank");

  const errors = attempted ? bankFormErrors(form, lookup) : {};
  const held = withdrawalsPaused && quote.fromNaira;

  // The list is big, so it is fetched ahead of the tap that needs it.
  useEffect(() => {
    void loadBankNames(network).catch(() => {});
  }, [network]);

  const edit = (change: Partial<BankForm>) => {
    setAttempted(false);
    setForm((current) => ({ ...current, ...change }));
  };

  /** Fills in someone the bank already confirmed. */
  const fillAccount = useCallback(
    async (account: BankPrefill, payNow: boolean) => {
      const bank = await bankOn(network, account.bank);
      setAttempted(false);
      setForm((current) => ({
        ...current,
        account: account.accountNumber,
        bank,
      }));
      setKnown({
        account: account.accountNumber,
        bank,
        name: titleCaseName(account.holder),
      });
      if (payNow && bank && !held) setPaying(true);
    },
    [network, held],
  );

  // An account picked on the crypto scanner; it is handed over only once.
  useEffect(() => {
    const scanned = takeBankPrefill();
    if (scanned) void fillAccount(scanned, true);
  }, [fillAccount]);

  /** Moves to another asset or network, whose own list may spell the bank differently. */
  const payFrom = async (next: BankForm) => {
    setPicker(null);
    if (next.asset !== asset) {
      setAmount("");
      setUnit("token");
    }
    const bank =
      next.network === network
        ? form.bank
        : await bankOn(next.network, form.bank);
    edit({ asset: next.asset, network: next.network, bank });
    setKnown((current) => current && { ...current, bank });
    // Back to the form when it needs an answer the amount step can't take.
    if (!bank || (withdrawalsPaused && next.network === NAIRA_NETWORK)) {
      setPaying(false);
    }
  };

  const openSaved = () => {
    if (saved.failed) void saved.reload();
    setPicker("saved");
  };

  const proceed = () => {
    if (Object.keys(bankFormErrors(form, lookup)).length > 0) {
      setAttempted(true);
      revealFirstError(fieldsRef.current);
      return;
    }
    setPaying(true);
  };

  const changeUnit = (next: PayoutUnit) => {
    if (next === unit) return;
    setAmount(quote.convert());
    setUnit(next);
  };

  if (payout.result) {
    return <BankSendSuccess payout={payout.result} name={name} />;
  }

  const closePicker = () => setPicker(null);
  const inNaira = quote.fromNaira || unit === "naira";

  return (
    <>
      <SendEntry
        initialTab={initialTab}
        onBack={goBack}
        onAccount={(account) => void fillAccount(account, true)}
      >
        {(toggle) => (
          <SendForm
            title="Pay a bank account"
            subtitle="We confirm the account name before anything moves."
            toggle={toggle}
            notice={held ? <WithdrawalsPausedNote /> : null}
            fieldsRef={fieldsRef}
            onBack={goBack}
            onContinue={proceed}
            held={held}
            balance={quote.balance}
            savedLabel="Saved beneficiaries"
            onSaved={openSaved}
          >
            <PickerField
              label="Asset"
              icon={<CoinMark src={sendOptionIcon(asset)} size="sm" eager />}
              value={asset}
              placeholder="Select asset"
              onOpen={() => setPicker("asset")}
            />
            {quote.fromNaira ? null : (
              <PickerField
                label="Network"
                icon={<CoinMark src={getAssetLogo(network)} size="sm" />}
                value={networkLabel(network)}
                placeholder="Select network"
                onOpen={() => setPicker("network")}
              />
            )}
            <PickerField
              label="Bank"
              icon={<BankLogo name={form.bank} />}
              value={form.bank && bankLabel(form.bank)}
              placeholder="Select bank"
              error={errors.bank}
              onOpen={() => setPicker("bank")}
            />
            <PasteField
              label="Account number"
              value={form.account}
              onChange={(value) =>
                edit({ account: digitsOf(value).slice(0, ACCOUNT_NUMBER_MAX) })
              }
              placeholder="Enter account number"
              inputMode="numeric"
              error={errors.account ?? lookup.error}
              hint={
                lookup.checking || name ? (
                  <FieldStatus name={lookup.checking ? undefined : name} />
                ) : null
              }
            />
          </SendForm>
        )}
      </SendEntry>

      {paying ? (
        <SendSheet
          recipient={{
            title: name,
            detail: `${form.account} • ${bankLabel(form.bank)}`,
          }}
          amount={amount}
          onAmount={setAmount}
          prefix={inNaira ? "₦" : undefined}
          suffix={inNaira ? undefined : asset}
          unitToggle={
            quote.fromNaira ? null : (
              <SegmentedToggle
                options={[
                  { value: "token", label: asset },
                  { value: "naira", label: "₦" },
                ]}
                value={unit}
                onChange={changeUnit}
                variant="soft"
                slide
              />
            )
          }
          quote={quote}
          transfer={payout}
          covered={picker !== null}
          onOpenSource={() => setPicker("asset")}
          onClose={() => setPaying(false)}
        />
      ) : null}

      {picker === "asset" ? (
        <AssetSheet
          picked={asset}
          live={PAYOUT_ASSETS}
          onPick={(code) => void payFrom(withPayoutAsset(form, code))}
          onClose={closePicker}
        />
      ) : null}
      {picker === "network" ? (
        <NetworkSheet
          choices={payoutNetworksFor(asset).map((option) => ({
            network: option,
          }))}
          picked={network}
          onPick={(option) => void payFrom({ ...form, network: option })}
          onClose={closePicker}
        />
      ) : null}
      {picker === "bank" ? (
        <BankSheet
          network={network}
          picked={form.bank}
          onPick={(bank) => {
            edit({ bank });
            closePicker();
          }}
          onClose={closePicker}
        />
      ) : null}
      {picker === "saved" ? (
        <SavedBanksSheet
          saved={saved}
          onPick={(account) => {
            closePicker();
            void fillAccount(account, false);
          }}
          onClose={closePicker}
        />
      ) : null}
    </>
  );
}
