import Image from "next/image";
import { SavedSheet } from "@/components/send/flow/saved-sheet";
import type {
  SavedRow,
  useSavedRecipients,
} from "@/hooks/use-saved-recipients";
import { getAssetLogo } from "@/lib/assets";
import { networkLabel } from "@/lib/send-assets";
import { shortenAddress } from "@/lib/transfer";
import { networkForChain } from "@/lib/wallet-address";

export type SavedWallet = {
  address: string;
  /** Undefined when it was saved on a chain we no longer send on. */
  network?: string;
  memo: string;
};

const toWallet = ({ details, identifier = "" }: SavedRow): SavedWallet => ({
  // Older rows only carry "chain:address".
  address: details?.walletAddress || identifier.split(":").pop() || "",
  network: details?.chain ? networkForChain(details.chain) : undefined,
  memo: details?.memo ?? "",
});

/** Wallet addresses sent to before. */
export function SavedWalletsSheet({
  saved,
  onPick,
  onClose,
}: {
  saved: ReturnType<typeof useSavedRecipients>;
  onPick: (wallet: SavedWallet) => void;
  onClose: () => void;
}) {
  const wallets =
    saved.rows?.map((row) => ({
      id: String(row._id ?? row.id),
      name: row.name,
      favorite: row.isFavorite,
      wallet: toWallet(row),
    })) ?? null;

  return (
    <SavedSheet
      title="Saved addresses"
      emptyText={
        saved.failed
          ? "Couldn't load your addresses. Close this and try again."
          : "Wallet addresses you send to will show up here."
      }
      recipients={
        wallets?.map(({ id, name, favorite, wallet }) => {
          const short = shortenAddress(wallet.address, 6, 6);
          return {
            id,
            title: `${favorite ? "★ " : ""}${name || short}`,
            detail: wallet.network
              ? `${short} • ${networkLabel(wallet.network)}`
              : short,
            icon: (
              <Image
                src={getAssetLogo(wallet.network ?? "")}
                alt=""
                width={40}
                height={40}
                className="size-10 shrink-0 rounded-full object-cover"
              />
            ),
          };
        }) ?? null
      }
      onPick={(id) => {
        const picked = wallets?.find((entry) => entry.id === id);
        if (picked) onPick(picked.wallet);
      }}
      onClose={onClose}
    />
  );
}
