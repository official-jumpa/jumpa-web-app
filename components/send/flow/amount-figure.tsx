import { cn } from "@/lib/cn";
import { formatAmount } from "@/lib/transfer";

/** Largest type that still fits the sheet, by how wide the figure runs. */
const TYPE = [
  { upTo: 8, size: "text-u-15/18" },
  { upTo: 10, size: "text-u-12.5/18" },
  { upTo: 13, size: "text-u-10/18" },
  { upTo: 17, size: "text-u-8/18" },
  { upTo: Number.POSITIVE_INFINITY, size: "text-u-6.5/18" },
] as const;

/** Ticker letters run about half as wide again as digits. */
const LETTER = 1.5;

/**
 * The amount being typed. Digits are keyed by their position, so only the one
 * just added animates in and the grouping commas move without a flicker.
 */
export function AmountFigure({
  value,
  prefix = "",
  suffix = "",
  bad,
}: {
  value: string;
  /** "₦", before the figure. */
  prefix?: string;
  /** "USDT", after it. */
  suffix?: string;
  /** More than can be sent. */
  bad: boolean;
}) {
  const text = formatAmount(value) || "0";
  const width =
    prefix.length + text.length + (suffix ? 1 + suffix.length * LETTER : 0);
  const { size } = TYPE.find(({ upTo }) => width <= upTo) ?? TYPE[4];
  let digit = 0;

  return (
    <p
      aria-live="polite"
      className={cn(
        "flex h-18 shrink-0 items-center justify-center overflow-hidden font-bold tracking-jumpa-snug whitespace-pre transition-[font-size,color] duration-200 ease-jumpa",
        size,
        bad
          ? "text-jumpa-danger"
          : value
            ? "text-jumpa-plum-950"
            : "text-jumpa-plum-300",
      )}
    >
      <span className="sr-only">{`${prefix}${text} ${suffix}`}</span>
      <span aria-hidden="true">
        {prefix}
        {[...text].map((char) => {
          if (char === ",") return <span key={`comma-${digit}`}>,</span>;
          digit += 1;
          return (
            <span key={digit} className="inline-block animate-pop-in">
              {char}
            </span>
          );
        })}
        {suffix ? ` ${suffix}` : null}
      </span>
    </p>
  );
}
