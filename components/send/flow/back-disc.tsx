import { CornerUpLeftIcon } from "@/components/ui/icons/corner-up-left";
import { cn } from "@/lib/cn";

const TONE = {
  /** Over the camera and the Pay Me gradient. */
  dark: "bg-jumpa-white/15 text-jumpa-white",
  light: "bg-jumpa-neutral-50 text-jumpa-primary-950",
} as const;

/** Round back button at the top left of the scan and send screens. */
export function BackDisc({
  onClick,
  tone = "light",
}: {
  onClick: () => void;
  tone?: keyof typeof TONE;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Go back"
      className={cn(
        "tap flex size-11 shrink-0 items-center justify-center rounded-full active:scale-92",
        TONE[tone],
      )}
    >
      <CornerUpLeftIcon className="size-6" />
    </button>
  );
}
