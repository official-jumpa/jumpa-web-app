import type { ComponentPropsWithoutRef, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

type TextFieldProps = ComponentPropsWithoutRef<"input"> & {
  label: ReactNode;
  /** Leading glyph, e.g. `<MailIcon />`. Sized and coloured here. */
  icon?: ReactNode;
  /** Optional control at the far end, e.g. a clear or password reveal toggle. */
  trailing?: ReactNode;
  /** Highlights the pill border & icon in red without an unfocused outer glow. */
  error?: boolean;
  /** Ref forwarded to the underlying `<input>`. */
  inputRef?: Ref<HTMLInputElement>;
};

/** Caption and pill, shared with the fields that are not a plain input. */
export const FIELD_LABEL =
  "text-[13px] leading-4 font-medium text-jumpa-neutral-775";
export const FIELD_PILL =
  "flex items-center gap-2.5 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 shadow-[0_1px_2px_rgba(23,12,46,0.03)] transition-[border-color,background-color,box-shadow] duration-150 focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white focus-within:shadow-[0_0_0_3px_rgba(143,18,255,0.10)]";

/** Labelled pill input. */
export function TextField({
  label,
  icon,
  trailing,
  error,
  inputRef,
  className,
  ...input
}: TextFieldProps) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className={FIELD_LABEL}>{label}</span>
      <span
        className={cn(
          FIELD_PILL,
          "h-12.5",
          error &&
            "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]",
        )}
      >
        {icon ? (
          <span
            className={cn(
              "shrink-0 [&>svg]:size-[18px]",
              error ? "text-jumpa-danger" : "text-jumpa-grey-500",
            )}
          >
            {icon}
          </span>
        ) : null}
        <input
          ref={inputRef}
          aria-invalid={error || undefined}
          className="min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400"
          {...input}
        />
        {trailing}
      </span>
    </label>
  );
}
