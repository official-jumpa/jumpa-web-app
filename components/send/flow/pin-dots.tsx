import { cn } from "@/lib/cn";

const SLOTS = [1, 2, 3, 4];

/** Four dots that fill as the PIN goes in, and turn red when it is refused. */
export function PinDots({ filled, error }: { filled: number; error: boolean }) {
  return (
    <div
      role="img"
      aria-label={`${filled} of ${SLOTS.length} digits entered`}
      className="flex gap-3"
    >
      {SLOTS.map((slot) => (
        <span
          key={slot}
          className={cn(
            "size-4.5 rounded-full transition-colors duration-200",
            error
              ? "bg-jumpa-danger"
              : slot <= filled
                ? "animate-pop-in bg-jumpa-primary-750"
                : "bg-jumpa-lavender-175",
          )}
        />
      ))}
    </div>
  );
}
