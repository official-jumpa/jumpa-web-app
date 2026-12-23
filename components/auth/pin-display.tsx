import { useTranslations } from "@/components/i18n/locale-provider";
import { cn } from "@/lib/cn";
import { COMMON_TEXT } from "@/lib/i18n/common";

/** The design's two boxes: auth panel and chat sheet. */
const TONE = {
  panel: {
    box: "gap-4 rounded-[22px] border border-[#ebe4f7] bg-[#faf8ff] shadow-[0_1px_2px_rgba(23,12,46,0.03)]",
    slot: "w-8",
    digit: "mb-3 text-[30px] font-semibold",
    rule: "h-[2.5px]",
  },
  sheet: {
    box: "h-20 gap-3 rounded-key border border-jumpa-neutral-275/10 bg-[#faf8ff]",
    slot: "w-8",
    digit: "mb-2 text-3xl font-semibold",
    rule: "h-1",
  },
} as const;

/** Fixed-length code box. `leading-[0]` keeps each rule on the baseline. */
export function PinDisplay({
  length,
  value,
  label,
  tone = "panel",
  error,
  reveal,
  autoFocus,
  disabled,
  onValueChange,
  onPasteClick,
}: {
  length: number;
  value: string;
  /** Optional caption above the box, e.g. "Enter your pin". */
  label?: string;
  tone?: keyof typeof TONE;
  /** Tints digits and underlines red — outer container border stays calm. */
  error?: boolean;
  /** Show the digits instead of masking them — right for a code, not a PIN. */
  reveal?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Enables typing, pasting and OTP autofill through a transparent field. */
  onValueChange?: (next: string) => void;
  /** Optional top-right Paste pill inside the code container. */
  onPasteClick?: () => void;
}) {
  const { controls } = useTranslations(COMMON_TEXT);
  const style = TONE[tone];
  const hasPaste = Boolean(onPasteClick);

  return (
    <div className="flex flex-col gap-3">
      {label ? (
        <p className="text-[13px] leading-4 font-medium text-jumpa-neutral-775">
          {label}
        </p>
      ) : null}

      <div
        className={cn(
          "relative flex items-center justify-center",
          style.box,
          tone === "panel" && (hasPaste ? "h-[106px] pt-7" : "h-[88px]"),
        )}
      >
        {onPasteClick ? (
          <button
            type="button"
            onClick={onPasteClick}
            disabled={disabled}
            className="tap absolute top-2.5 right-3 z-20 inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full bg-[#f1e8ff] px-2.5 text-[11px] font-semibold text-jumpa-primary-600 transition-colors hover:bg-[#e8d9ff] active:scale-95 disabled:opacity-50"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="size-3 shrink-0"
            >
              <rect
                x="5"
                y="4.5"
                width="7.5"
                height="9"
                rx="1.5"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M3.5 10.5V3.5C3.5 2.67157 4.17157 2 5 2H9.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span>Paste</span>
          </button>
        ) : null}

        {Array.from({ length }, (_, slot) => {
          const filled = slot < value.length;
          // Where the next digit lands — the caret slot.
          const active = slot === value.length;
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: slots never reorder
              key={slot}
              className={cn(
                "relative flex h-10 flex-col justify-end",
                style.slot,
              )}
            >
              <span
                className={cn(
                  "text-center font-numeric leading-[0]",
                  style.digit,
                  error
                    ? "text-jumpa-danger"
                    : "text-jumpa-neutral-900",
                )}
              >
                {filled ? (reveal ? value[slot] : "*") : ""}
              </span>

              {active && !error ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-2 mx-auto h-5.5 w-0.5 animate-caret rounded-full bg-jumpa-primary-600"
                />
              ) : null}

              <span
                className={cn(
                  "w-full rounded-full transition-colors",
                  style.rule,
                  error
                    ? "bg-jumpa-danger"
                    : active
                      ? "bg-jumpa-primary-600"
                      : filled
                        ? "bg-jumpa-neutral-900"
                        : "bg-[#d6cce8]",
                )}
              />
            </span>
          );
        })}

        {onValueChange ? (
          // Transparent, not hidden: paste and autofill need a real field.
          // `inputMode="none"` keeps the OS keyboard off the on-screen pad.
          <input
            type="text"
            value={value}
            disabled={disabled}
            onChange={(event) => onValueChange(event.target.value)}
            // Paste replaces rather than appends; no maxLength, it counts separators.
            onPaste={(event) => {
              event.preventDefault();
              onValueChange(event.clipboardData.getData("text"));
            }}
            inputMode="none"
            autoComplete="one-time-code"
            autoCorrect="off"
            spellCheck={false}
            // biome-ignore lint/a11y/noAutofocus: the screen exists to take this entry
            autoFocus={autoFocus}
            aria-label={label ?? (reveal ? controls.verificationCode : controls.pin)}
            className="absolute inset-0 z-10 size-full bg-transparent text-center text-transparent caret-transparent outline-none"
          />
        ) : null}
      </div>
    </div>
  );
}
