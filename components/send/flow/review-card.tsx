import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ReviewRow = {
  label: string;
  /** Leave out while it is still being looked up; a loading bar shows instead. */
  value?: ReactNode;
  /** Width of that bar. */
  bar?: string;
};

/** Label-and-value rows on pale lavender: confirm recipient, and the transfer review. */
export function ReviewCard({
  rows,
  strong = false,
  ruled = false,
}: {
  rows: readonly ReviewRow[];
  strong?: boolean;
  /** Dashed rules between the rows. */
  ruled?: boolean;
}) {
  return (
    <dl className="flex flex-col rounded-key bg-jumpa-lavender-60 px-5 py-1.5">
      {rows.map(({ label, value, bar }, index) => (
        <Fragment key={label}>
          {ruled && index > 0 ? (
            <span aria-hidden="true" className="rule-dashed -mb-px h-px" />
          ) : null}
          <div className="flex h-9 items-center justify-between gap-4 text-sm leading-4.5">
            <dt className="shrink-0 text-jumpa-plum-500">{label}</dt>
            {value === undefined ? (
              <dd
                className={cn(
                  "h-4.5 animate-pulse rounded-pill bg-jumpa-plum-200",
                  bar ?? "w-24",
                )}
              >
                <span className="sr-only">Loading</span>
              </dd>
            ) : (
              <dd
                className={cn(
                  "min-w-0 animate-fade truncate text-right text-jumpa-plum-950",
                  strong ? "font-bold" : "font-medium tracking-jumpa-snug",
                )}
              >
                {value}
              </dd>
            )}
          </div>
        </Fragment>
      ))}
    </dl>
  );
}
