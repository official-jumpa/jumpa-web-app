/** Who is being paid, with the green tick that says they checked out. */
export function RecipientCard({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="flex h-18 shrink-0 items-center gap-3 rounded-key bg-jumpa-white px-4 inset-ring inset-ring-jumpa-lavender-125">
      <span className="flex size-10 shrink-0 animate-pop-in items-center justify-center rounded-full bg-jumpa-success-600 text-jumpa-white">
        <svg
          viewBox="0 0 40 40"
          fill="none"
          aria-hidden="true"
          focusable="false"
          className="size-full"
        >
          <path
            d="M13 20L18 25L27 14"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-u-4/5 font-medium tracking-jumpa-snug text-jumpa-plum-950">
          {title}
        </span>
        <span className="truncate text-u-3.25/4 tracking-jumpa-snug text-jumpa-plum-500">
          {detail}
        </span>
      </span>
    </div>
  );
}
