import type { ReactNode } from "react";
import { ChoiceRow } from "@/components/send/flow/choice-row";
import { PickerSheet } from "@/components/send/flow/picker-sheet";

export type SavedRecipient = {
  id: string;
  title: string;
  detail: string;
  icon: ReactNode;
};

const EMPTY_BARS = ["first", "second", "third"];

/** People paid before, saved ones first. */
export function SavedSheet({
  title,
  emptyText,
  recipients,
  onPick,
  onClose,
}: {
  title: string;
  emptyText: string;
  /** Null while they are being fetched. */
  recipients: readonly SavedRecipient[] | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <PickerSheet title={title} onClose={onClose}>
      <ul className="flex min-h-60 flex-col gap-3">
        {recipients
          ? recipients.map(({ id, ...row }) => (
              <li key={id} className="animate-fade">
                <ChoiceRow
                  {...row}
                  size="lg"
                  picked={false}
                  onPick={() => onPick(id)}
                />
              </li>
            ))
          : EMPTY_BARS.map((bar) => (
              <li
                key={bar}
                className="h-18 animate-pulse rounded-surface bg-jumpa-lavender-60"
              />
            ))}
        {recipients?.length === 0 ? (
          <li className="m-auto max-w-60 text-center text-sm leading-5 text-jumpa-plum-500">
            {emptyText}
          </li>
        ) : null}
      </ul>
    </PickerSheet>
  );
}
