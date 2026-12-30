import { CoinMark } from "@/components/send/flow/coin-mark";
import { PickMark } from "@/components/send/flow/pick-mark";
import { SOON, SoonTag } from "@/components/ui/soon-tag";
import { cn } from "@/lib/cn";
import type { SendOption } from "@/lib/send-assets";

/** One currency or coin in the asset sheet. */
export function AssetRow({
  option,
  picked,
  live,
  onPick,
}: {
  option: SendOption;
  picked: boolean;
  live: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={!live}
      aria-pressed={picked}
      className={cn(
        "tap relative flex h-14 w-full items-center gap-5 rounded-tile pr-4 pl-4.25 text-left inset-ring inset-ring-jumpa-primary-50 transition-colors duration-200 active:scale-[0.99]",
        picked ? "bg-jumpa-surface" : "bg-jumpa-neutral-50",
      )}
    >
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-5",
          live ? "" : SOON,
        )}
      >
        <CoinMark src={option.icon} />
        <span className="flex min-w-0 flex-1 flex-col text-jumpa-slate-600">
          <span className="text-sm leading-4.25 font-medium">
            {option.code}
          </span>
          <span className="truncate text-xs leading-4.25 tracking-jumpa-tight">
            {option.name}
          </span>
        </span>
      </span>
      {live ? (
        <PickMark picked={picked} />
      ) : (
        <SoonTag className="top-1/2 right-4 -translate-y-1/2" />
      )}
    </button>
  );
}
