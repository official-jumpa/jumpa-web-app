import type { SVGProps } from "react";

/** Torch on the scanner. */
export function FlashlightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="13 13 26 26"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        d="M22.5 22V36H29.5V22M19.5 14H32.5L30.5 22H21.5L19.5 14Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
