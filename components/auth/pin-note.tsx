import { SealAlertIcon } from "@/components/ui/icons/seal-alert";

export type PinNoteCopy = { heading: string; body: string };

/**
 * One entry per screen that draws a PIN note. They used to share a single
 * sentence, which said the same thing four times over and nothing about the
 * screen you were on.
 */
export const PIN_NOTES = {
  /** Sign-up: the transaction PIN is being chosen for the first time. */
  create: {
    heading: "Your PIN is not your login password",
    body: "It authorizes payments on this device. Pick one you’ll remember and avoid 1234 or a birth year.",
  },
  /** Sign-up: the same PIN typed a second time. */
  confirm: {
    heading: "Both entries must match",
    body: "You’ll enter this PIN to approve every payment, so make sure it’s one you can recall easily.",
  },
  /** Upgrading an older wallet to the encrypted PIN. */
  migrate: {
    heading: "Only your PIN changes here",
    body: "Your funds and recovery phrase are untouched. This upgrades how the PIN is stored on your device.",
  },
} as const satisfies Record<string, PinNoteCopy>;

/**
 * High-contrast warm amber callout card under a PIN box.
 */
export function PinNote({ note }: { note: PinNoteCopy }) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3.5 text-[#92400e]">
      <SealAlertIcon className="mt-0.5 size-5 shrink-0 text-[#b45309]" />
      <div className="flex flex-col gap-1 text-xs leading-4.5">
        <p className="font-semibold text-[#92400e]">{note.heading}</p>
        <p className="text-[#b45309]">{note.body}</p>
      </div>
    </div>
  );
}
