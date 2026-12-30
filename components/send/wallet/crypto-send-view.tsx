"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AssetSheet } from "@/components/send/flow/asset-sheet";
import { CoinMark } from "@/components/send/flow/coin-mark";
import { NetworkSheet } from "@/components/send/flow/network-sheet";
import { PasteField } from "@/components/send/flow/paste-field";
import { PickerField } from "@/components/send/flow/picker-field";
import { SendEntry } from "@/components/send/flow/send-entry";
import { SendForm } from "@/components/send/flow/send-form";
import { SendSheet } from "@/components/send/flow/send-sheet";
import { CryptoSendSuccess } from "@/components/send/wallet/crypto-send-success";
import { MemoField } from "@/components/send/wallet/memo-field";
import { SavedWalletsSheet } from "@/components/send/wallet/saved-wallets-sheet";
import { useGoBack } from "@/components/ui/back-link";
import { useCryptoQuote } from "@/hooks/use-crypto-quote";
import { useCryptoSend } from "@/hooks/use-crypto-send";
import { useSavedRecipients } from "@/hooks/use-saved-recipients";
import { getAssetLogo } from "@/lib/assets";
import { networkLabel, sendOptionIcon } from "@/lib/send-assets";
import {
  NETWORK_CONFIGS,
  NETWORKS,
  SEND_ASSETS,
  shortenAddress,
} from "@/lib/transfer";
import { revealFirstError } from "@/lib/validation";
import {
  addressError,
  type CryptoForm,
  EMPTY_CRYPTO_FORM,
  onSendNetwork,
  withAddress,
  withSendAsset,
} from "@/lib/wallet-address";

type Picker = "asset" | "network" | "saved" | null;

/** Naira is listed too, and opens the bank form: it can't go to a wallet address. */
const LIVE = [...SEND_ASSETS, "NGN"];

/** Send a coin to a wallet address, typed in or scanned. */
export function CryptoSendView({
  /** Arrives from the main scanner. */
  initialAddress,
}: {
  initialAddress?: string;
}) {
  const router = useRouter();
  const goBack = useGoBack("/home");
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(() =>
    withAddress(EMPTY_CRYPTO_FORM, initialAddress?.trim() ?? ""),
  );
  const [attempted, setAttempted] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");

  const { asset, network, address, memo } = form;
  const { supportsMemo, assets } = NETWORK_CONFIGS[network];
  const quote = useCryptoQuote(form, amount);
  const send = useCryptoSend({ form, amount, quote });
  const saved = useSavedRecipients("wallet");

  const edit = (next: CryptoForm) => {
    setAttempted(false);
    if (next.asset !== asset) setAmount("");
    setForm(next);
  };

  const pickAsset = (code: string) => {
    if (code === "NGN") return router.push("/send/bank");
    edit(withSendAsset(form, code));
    setPicker(null);
  };

  const openSaved = () => {
    if (saved.failed) void saved.reload();
    setPicker("saved");
  };

  const proceed = () => {
    if (addressError(address, network)) {
      setAttempted(true);
      revealFirstError(fieldsRef.current);
      return;
    }
    setPaying(true);
  };

  if (send.result) {
    return <CryptoSendSuccess send={send.result} address={address.trim()} />;
  }

  const closePicker = () => setPicker(null);

  return (
    <>
      <SendEntry
        onBack={goBack}
        onWallet={(scanned) => edit(withAddress(form, scanned))}
      >
        {(toggle) => (
          <SendForm
            title="Send Crypto"
            subtitle="Check the network matches the recipient’s wallet before you send."
            toggle={toggle}
            fieldsRef={fieldsRef}
            onBack={goBack}
            onContinue={proceed}
            balance={quote.balance}
            savedLabel="Saved addresses"
            onSaved={openSaved}
          >
            <PickerField
              label="Asset"
              icon={<CoinMark src={sendOptionIcon(asset)} size="sm" eager />}
              value={asset}
              placeholder="Select asset"
              onOpen={() => setPicker("asset")}
            />
            <PickerField
              label="Network"
              icon={<CoinMark src={getAssetLogo(network)} size="sm" />}
              value={networkLabel(network)}
              placeholder="Select network"
              onOpen={() => setPicker("network")}
            />
            <PasteField
              label="Wallet address"
              value={address}
              onChange={(value) => edit(withAddress(form, value))}
              placeholder="Enter wallet address"
              restText={(value) => shortenAddress(value, 6, 6)}
              tone="white"
              error={attempted ? addressError(address, network) : undefined}
            />
            {supportsMemo ? (
              <MemoField
                value={memo}
                onChange={(value) => edit({ ...form, memo: value })}
              />
            ) : null}
          </SendForm>
        )}
      </SendEntry>

      {paying ? (
        <SendSheet
          recipient={{
            title: shortenAddress(address.trim(), 6, 6),
            detail: `Valid address • ${networkLabel(network)}`,
          }}
          amount={amount}
          onAmount={setAmount}
          suffix={asset}
          quote={quote}
          warning="Crypto transfers can’t be reversed."
          transfer={send}
          covered={picker !== null}
          onOpenSource={() => setPicker("asset")}
          onClose={() => setPaying(false)}
        />
      ) : null}

      {picker === "asset" ? (
        <AssetSheet
          picked={asset}
          // Past the form the network is settled, so only its own coins can be swapped in.
          live={paying ? assets : LIVE}
          onPick={pickAsset}
          onClose={closePicker}
        />
      ) : null}
      {picker === "network" ? (
        <NetworkSheet
          choices={NETWORKS.filter((option) =>
            NETWORK_CONFIGS[option].assets.includes(asset),
          ).map((option) => ({
            network: option,
            fee: `Fee ${option === network ? quote.feeLabel : NETWORK_CONFIGS[option].feeLabel}`,
          }))}
          picked={network}
          onPick={(option) => {
            edit(onSendNetwork(form, option));
            closePicker();
          }}
          onClose={closePicker}
        />
      ) : null}
      {picker === "saved" ? (
        <SavedWalletsSheet
          saved={saved}
          onPick={(wallet) => {
            const on = wallet.network
              ? onSendNetwork(form, wallet.network)
              : form;
            edit({ ...withAddress(on, wallet.address), memo: wallet.memo });
            closePicker();
          }}
          onClose={closePicker}
        />
      ) : null}
    </>
  );
}
