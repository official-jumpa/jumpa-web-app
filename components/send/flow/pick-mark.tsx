/** Radio mark at the end of a row: an empty ring, or a purple disc with a lime tick. */
export function PickMark({ picked }: { picked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-5 shrink-0 items-center justify-center"
    >
      {picked ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className="size-full animate-pop-in rounded-full bg-jumpa-primary-600 text-jumpa-alt-400"
        >
          <path
            d="M5 10L7.79289 12.7929C8.18342 13.1834 8.81658 13.1834 9.20711 12.7929L15 7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <span className="size-4.5 rounded-full border border-jumpa-lavender-225 bg-jumpa-white" />
      )}
    </span>
  );
}
