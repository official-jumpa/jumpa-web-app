import { BankLogo } from "@/components/send/flow/bank-logo";
import { SavedSheet } from "@/components/send/flow/saved-sheet";
import type { useSavedRecipients } from "@/hooks/use-saved-recipients";
import { bankLabel } from "@/lib/bank-logos";
import type { BankPrefill } from "@/lib/bank-prefill";
import { titleCaseName } from "@/lib/transfer";

/** Bank accounts paid before. */
export function SavedBanksSheet({
  saved,
  onPick,
  onClose,
}: {
  saved: ReturnType<typeof useSavedRecipients>;
  onPick: (account: BankPrefill) => void;
  onClose: () => void;
}) {
  const people =
    saved.rows?.map((row) => ({
      id: String(row._id ?? row.id),
      favorite: row.isFavorite,
      account: {
        accountNumber: row.details?.accountNumber ?? "",
        bank: row.details?.bankName ?? "",
        holder: row.name ?? "",
      },
    })) ?? null;

  return (
    <SavedSheet
      title="Saved beneficiaries"
      emptyText={
        saved.failed
          ? "Couldn't load your beneficiaries. Close this and try again."
          : "Bank accounts you pay will show up here."
      }
      recipients={
        people?.map(({ id, favorite, account }) => ({
          id,
          title: `${favorite ? "★ " : ""}${titleCaseName(account.holder)}`,
          detail: `${account.accountNumber} • ${bankLabel(account.bank)}`,
          icon: <BankLogo name={account.bank} size="md" />,
        })) ?? null
      }
      onPick={(id) => {
        const person = people?.find((entry) => entry.id === id);
        if (person) onPick(person.account);
      }}
      onClose={onClose}
    />
  );
}
