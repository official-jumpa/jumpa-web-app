import { cn } from "@/lib/cn";

/** Disc, glyph and line weight per size; the X is drawn on a 10-unit square. */
const SIZE = {
  sm: { disc: "size-7.5 text-jumpa-indigo-800", glyph: "size-2.5", line: 1.6 },
  md: { disc: "size-9 text-jumpa-plum-950", glyph: "size-3", line: 2 },
  lg: { disc: "size-11 text-jumpa-plum-950", glyph: "size-4.25", line: 1.6 },
} as const;

/** Lavender disc that dismisses a sheet. */
export function CloseDisc({
  onClick,
  size = "sm",
}: {
  onClick: () => void;
  size?: keyof typeof SIZE;
}) {
  const { disc, glyph, line } = SIZE[size];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className={cn(
        "tap flex shrink-0 items-center justify-center rounded-full bg-jumpa-lavender-80 active:scale-90",
        disc,
      )}
    >
      <svg
        viewBox="-1 -1 12 12"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={glyph}
      >
        <path
          d="M0 0L10 10M10 0L0 10"
          stroke="currentColor"
          strokeWidth={line}
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
