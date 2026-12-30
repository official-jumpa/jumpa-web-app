import type { ReactNode } from "react";
import { useTranslations } from "@/components/i18n/locale-provider";
import { BackspaceIcon } from "@/components/ui/icons/backspace";
import { triggerHaptic } from "@/lib/haptics";
import { COMMON_TEXT } from "@/lib/i18n/common";

/** Reading order; the blank cell keeps "0" centred. */
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

const KEY_CLASS =
  "tap flex cursor-pointer items-center justify-center border border-[#efefef] bg-[#fafafa] " +
  "font-numeric shadow-[0_1px_1px_rgba(23,12,46,0.03)] " +
  "outline-none focus-visible:ring-2 focus-visible:ring-jumpa-primary-600/30 " +
  "active:scale-95 active:bg-[#f0edf7] disabled:opacity-40";

/**
 * `sm` is the same pad drawn smaller, for a screen that also carries a CTA under it.
 * `lg` is the bank and crypto send pad; its type is in spacing steps so it scales with the sheet.
 */
const SIZE = {
  md: {
    grid: "gap-2.5",
    key: "h-[58px] rounded-2xl text-[26px] leading-none font-medium text-jumpa-neutral-900",
    del: "h-5.5 w-8",
  },
  sm: {
    grid: "gap-2",
    key: "h-[52px] rounded-xl text-[24px] leading-none font-medium text-jumpa-neutral-900",
    del: "h-5 w-7.5",
  },
  lg: {
    grid: "gap-x-2.5 gap-y-2",
    key: "h-16 rounded-key text-u-9/9 font-medium text-jumpa-black",
    del: "h-6.5 w-10.25",
  },
} as const;

/** Frame the auth screens put around the pad. */
export const KEYPAD_PANEL =
  "-mx-1.5 rounded-[28px] border border-black/[0.05] bg-jumpa-white px-4 py-4 shadow-[0_-2px_16px_rgba(23,12,46,0.03)]";

/** On-screen number pad. Panel chrome stays outside; the chat sheet is its own panel. */
export function NumericKeypad({
  onDigit,
  onBackspace,
  disabled,
  className,
  withDecimal = false,
  leftKey,
  size = "md",
}: {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  size?: keyof typeof SIZE;
  /** Locks the pad while the entry is being checked. */
  disabled?: boolean;
  /** Panel around the grid, if the screen calls for one. */
  className?: string;
  /** Show a decimal point (.) in the bottom-left position */
  withDecimal?: boolean;
  /** Fills the bottom-left cell when there is no decimal point, e.g. a biometric key. */
  leftKey?: ReactNode;
}) {
  const { controls } = useTranslations(COMMON_TEXT);
  const keys = [
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    withDecimal ? "." : "",
    "0",
    "del",
  ];
  const style = SIZE[size];
  const keyClass = `${KEY_CLASS} ${style.key}`;

  return (
    <div className={className}>
      <div className={`grid grid-cols-3 grid-rows-4 ${style.grid}`}>
        {keys.map((key, index) =>
          key === "" ? (
            <span key={`blank-${index}`} className="flex items-center justify-center">
              {leftKey}
            </span>
          ) : key === "del" ? (
            <button
              key={key}
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onBackspace();
              }}
              disabled={disabled}
              aria-label={controls.deleteDigit}
              className={keyClass}
            >
              <BackspaceIcon className={style.del} />
            </button>
          ) : (
            <button
              key={key}
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onDigit(key);
              }}
              disabled={disabled}
              className={keyClass}
            >
              {key}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
