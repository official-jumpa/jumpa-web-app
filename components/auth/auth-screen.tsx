import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Shell for every auth screen; `footer` holds the viewport bottom until the body
 * outgrows it. `--auth-gap`/`--auth-pb` are properties because `cn` only concatenates.
 */
export function AuthScreen({
  header,
  footer,
  children,
  className,
}: {
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col px-5.5 pt-[calc(env(safe-area-inset-top)+1rem)]",
        "pb-[calc(var(--auth-pb,28px)+env(safe-area-inset-bottom))]",
        className,
      )}
    >
      {header}
      <main className="flex flex-1 flex-col pt-[var(--auth-gap,24px)]">
        {children}
      </main>
      {footer}
    </div>
  );
}

/** Page title and subtitle. Each screen caps its own width, hence the two class props. */
export function AuthHeading({
  title,
  className,
  titleClassName,
  children,
}: {
  title: ReactNode;
  className?: string;
  titleClassName?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <h1
        className={cn(
          "text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900",
          titleClassName,
        )}
      >
        {title}
      </h1>
      {children ? (
        <div className="text-sm leading-5 text-jumpa-grey-500">{children}</div>
      ) : null}
    </div>
  );
}
