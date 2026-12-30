import type { ReactNode } from "react";
import { PickMark } from "@/components/send/flow/pick-mark";
import { cn } from "@/lib/cn";

const SIZE = {
  /** One line: banks. */
  sm: {
    row: "h-13 gap-3 rounded-row px-3",
    title: "text-base font-medium",
    detail: "text-note tracking-jumpa-snug",
    ring: false,
  },
  /** A line and its small print: networks. */
  md: {
    row: "h-15 gap-3 rounded-row px-3",
    title: "text-body tracking-jumpa-snug",
    detail: "text-xs tracking-jumpa-snug",
    ring: false,
  },
  /** Two lines with a border of its own: accounts found and saved recipients. */
  lg: {
    row: "h-18 gap-3 rounded-surface px-4",
    title: "text-base font-medium tracking-jumpa-snug",
    detail: "text-note tracking-jumpa-snug",
    ring: true,
  },
} as const;

/** A row to pick in a sheet: lavender with a purple border and a tick once picked. */
export function ChoiceRow({
  icon,
  title,
  detail,
  picked,
  size = "sm",
  onPick,
}: {
  icon?: ReactNode;
  title: string;
  detail?: string;
  picked: boolean;
  size?: keyof typeof SIZE;
  onPick: () => void;
}) {
  const style = SIZE[size];

  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onPick}
      className={cn(
        "tap flex w-full shrink-0 items-center text-left transition-[background-color,box-shadow] duration-200 active:scale-[0.99]",
        style.row,
        picked
          ? "bg-jumpa-lavender-75 inset-ring-[1.5px] inset-ring-jumpa-primary-600"
          : style.ring
            ? "bg-jumpa-white inset-ring inset-ring-jumpa-lavender-125"
            : "bg-jumpa-white",
      )}
    >
      {icon}
      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col",
          size === "md" ? "" : "gap-1",
        )}
      >
        <span
          className={cn("truncate leading-5 text-jumpa-plum-950", style.title)}
        >
          {title}
        </span>
        {detail ? (
          <span
            className={cn(
              "truncate leading-4 text-jumpa-plum-500",
              style.detail,
            )}
          >
            {detail}
          </span>
        ) : null}
      </span>
      {picked || style.ring ? <PickMark picked={picked} /> : null}
    </button>
  );
}
