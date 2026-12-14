import Link from "next/link";
import type { ReactNode } from "react";
import { CircleInformationIcon } from "@/components/ui/icons/circle-information";
import { SealAlertIcon } from "@/components/ui/icons/seal-alert";
import { cn } from "@/lib/cn";

/** `danger` blocks the action; `info` is a step still to do. */
const TONE = {
  danger: {
    ground: "bg-jumpa-danger-50",
    mark: "text-jumpa-danger",
    Icon: SealAlertIcon,
  },
  info: {
    ground: "bg-jumpa-primary-50",
    mark: "text-jumpa-primary-600",
    Icon: CircleInformationIcon,
  },
} as const;

/** A blocked state with its way out: what is wrong, why, and the actions that fix it. */
export function Notice({
  tone = "danger",
  title,
  children,
  actions,
}: {
  tone?: keyof typeof TONE;
  title: string;
  /** The reason, in a sentence; figures worth reading go in `<b>`. */
  children?: ReactNode;
  /** `NoticeAction`s; they share the row, and stack when it is too narrow for both. */
  actions?: ReactNode;
}) {
  const { ground, mark, Icon } = TONE[tone];

  return (
    <div
      role="alert"
      className={cn(
        "flex animate-rise flex-col gap-3 rounded-panel p-3.5",
        ground,
      )}
    >
      <div className="flex gap-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-jumpa-white">
          <Icon className={cn("size-4", mark)} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
          <p className="text-sm leading-4.5 font-semibold tracking-jumpa-snug text-jumpa-ink">
            {title}
          </p>
          {children ? (
            <p className="text-xs leading-4.5 text-jumpa-ink-muted [&>b]:font-semibold [&>b]:text-jumpa-ink">
              {children}
            </p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

const ACTION = {
  solid: "bg-jumpa-primary-600 text-jumpa-white",
  quiet: "bg-jumpa-white text-jumpa-primary-600",
} as const;

const ACTION_BASE =
  "tap flex h-10 flex-1 items-center justify-center rounded-pill px-3 text-xs leading-none font-semibold tracking-jumpa-snug whitespace-nowrap active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

/** A way out of a `Notice`: a link when given `href`, a button otherwise. */
export function NoticeAction({
  variant = "solid",
  href,
  onClick,
  disabled,
  children,
}: {
  variant?: keyof typeof ACTION;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const classes = cn(ACTION_BASE, ACTION[variant]);

  if (href) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={classes}
    >
      {children}
    </button>
  );
}
