import { CloseDisc } from "@/components/send/flow/close-disc";
import { cn } from "@/lib/cn";

const SIZE = {
  md: "text-lg leading-5 font-semibold tracking-jumpa-tighter text-jumpa-black",
  lg: "text-title leading-7.5 font-bold tracking-jumpa-snug text-jumpa-plum-950",
} as const;

/** Sheet title with its close button. */
export function SheetHeading({
  title,
  size = "md",
  onClose,
}: {
  title: string;
  size?: keyof typeof SIZE;
  onClose: () => void;
}) {
  return (
    <div className="flex h-7.5 items-center justify-between gap-3">
      <h2 className={cn("truncate", SIZE[size])}>{title}</h2>
      <CloseDisc onClick={onClose} />
    </div>
  );
}
