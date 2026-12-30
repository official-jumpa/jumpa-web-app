import type { Ref } from "react";

const CORNERS = [
  "M2 42V18C2 13.7565 3.68571 9.68686 6.68629 6.68628C9.68688 3.6857 13.7565 2 18 2H42",
  "M203 42V18C203 13.7565 201.314 9.68686 198.314 6.68628C195.313 3.6857 191.243 2 187 2H163",
  "M2 163V187C2 191.243 3.68571 195.313 6.68629 198.314C9.68688 201.314 13.7565 203 18 203H42",
  "M203 163V187C203 191.243 201.314 195.313 198.314 198.314C195.313 201.314 191.243 203 187 203H163",
] as const;

/** Corner brackets and the sweeping beam. Only the picture inside this box is read. */
export function Viewfinder({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className="relative size-51.25 shrink-0">
      <svg
        viewBox="0 0 205 205"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="size-full text-jumpa-white"
      >
        {CORNERS.map((d) => (
          <path
            key={d}
            d={d}
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      {/* The beam rides its carrier's bottom edge, so the sweep is one `translate`. */}
      <span
        aria-hidden="true"
        className="absolute inset-x-4.5 inset-y-5 -translate-y-1/2 animate-qr-beam"
      >
        <span className="absolute inset-x-0 bottom-0 h-0.75 rounded-pill bg-jumpa-alt-375" />
      </span>
    </div>
  );
}
