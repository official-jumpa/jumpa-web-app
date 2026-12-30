/** "From Naira wallet · ₦144,760.21". Opens the asset sheet to pay with something else. */
export function SourcePill({
  source,
  held,
  onOpen,
}: {
  source: string;
  held: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="tap flex h-11 max-w-full items-center gap-2 rounded-surface bg-jumpa-lavender-75 px-5.5 text-u-3.25/4 active:scale-[0.98]"
    >
      <span className="shrink-0 text-jumpa-plum-500">From</span>
      <span className="truncate font-medium text-jumpa-primary-850">
        {held ? `${source} · ${held}` : source}
      </span>
      <svg
        viewBox="0 0 12 12"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="ml-3 size-3 shrink-0 text-jumpa-primary-850"
      >
        <path
          d="M1 3.5L6 8.5L11 3.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
