import type { SVGProps } from "react";

/** Picture frame on the scanner's "Album" button. */
export function AlbumIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="17 17 26 26"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        d="M23 18H37C39.7614 18 42 20.2386 42 23V37C42 39.7614 39.7614 42 37 42H23C20.2386 42 18 39.7614 18 37V23C18 20.2386 20.2386 18 23 18Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M25.5 27C26.8807 27 28 25.8807 28 24.5C28 23.1193 26.8807 22 25.5 22C24.1193 22 23 23.1193 23 24.5C23 25.8807 24.1193 27 25.5 27Z"
        fill="currentColor"
      />
      <path
        d="M18.5 38L26 30L40 40.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
