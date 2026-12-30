import type { ReactNode } from "react";

/** Labelled 60px disc at the foot of the scanner and of Pay Me. */
export function DiscAction({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex shrink-0 flex-col items-center gap-2.75 text-jumpa-white active:scale-95"
    >
      <span className="flex size-15 items-center justify-center rounded-full bg-jumpa-white/14">
        {icon}
      </span>
      <span className="text-sm leading-4.5">{label}</span>
    </button>
  );
}
