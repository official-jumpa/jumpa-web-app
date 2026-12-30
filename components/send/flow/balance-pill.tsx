import { cn } from "@/lib/cn";

const TONE = {
  dark: {
    pill: "h-8.75 gap-2 bg-jumpa-white/14 px-3.5",
    dot: "size-1.5 bg-jumpa-alt-375",
    label: "text-xs text-jumpa-white/70",
    amount: "text-note text-jumpa-white",
  },
  light: {
    pill: "h-11 min-w-59 gap-2.5 bg-jumpa-lavender-75 px-4.5",
    dot: "size-2 bg-jumpa-success-600",
    label: "text-sm text-jumpa-plum-500",
    amount: "text-cta text-jumpa-primary-850",
  },
} as const;

/** "Balance ₦144,760.21". Holds its height while the figure loads, so nothing under it jumps. */
export function BalancePill({
  value,
  tone = "light",
}: {
  value: string | null;
  tone?: keyof typeof TONE;
}) {
  const style = TONE[tone];

  return (
    <div
      className={cn(
        "flex items-center rounded-pill transition-opacity duration-300 ease-jumpa",
        style.pill,
        value ? "opacity-100" : "opacity-0",
      )}
    >
      <span aria-hidden="true" className={cn("rounded-full", style.dot)} />
      <span className={cn("leading-4", style.label)}>Balance</span>
      <span className={cn("ml-1 leading-4 font-bold", style.amount)}>
        {value}
      </span>
    </div>
  );
}
