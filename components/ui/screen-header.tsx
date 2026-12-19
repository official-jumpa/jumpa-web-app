import Image from "next/image";
import type { ReactNode } from "react";
import { BackButton, BackLink } from "@/components/ui/back-link";

/** Title type and colour together — `cn` is a plain join, so neither can be overridden. */
const TITLE_STYLE = {
  base: "text-base leading-4.5 text-jumpa-black",
  /** Transaction history, profile, send, and devices. */
  lg: "text-lg leading-4 tracking-jumpa-snug text-jumpa-black",
  /** Airtime and data. */
  bill: "text-[17px] leading-none text-jumpa-ink",
  /** Delete account: 17px semibold on ink. */
  strong: "text-[17px] leading-5 text-jumpa-ink",
} as const;

const STICKY_GUTTER = {
  app: "-mx-4.5 px-4.5",
  wide: "-mx-4.5 px-4.5 md:-mx-10 md:px-10",
} as const;

/** Default screen header across Jumpa: liquid-glass back chevron, optional centred title/node, trailing action. */
export function ScreenHeader({
  back = "/home",
  onBack,
  title,
  titleWeight = "semibold",
  titleStyle = "base",
  center,
  action,
  brand,
  sticky,
  gutter = "app",
  round,
}: {
  /** Where a direct load goes back to; in-app the chevron steps back through history. */
  back?: string;
  /** Steps back inside the screen instead of through history. */
  onBack?: () => void;
  title?: string;
  /** Default is semibold; some frames draw medium. */
  titleWeight?: "semibold" | "medium";
  titleStyle?: keyof typeof TITLE_STYLE;
  center?: ReactNode;
  action?: ReactNode;
  /** Shows the Jumpa wordmark in the trailing slot when no `action` is passed (auth screens). */
  brand?: boolean;
  /** Sticks the header to the top on long scrolling screens (support, FAQ, legal). */
  sticky?: boolean;
  /** Sticky gutter matching the parent container's horizontal padding. */
  gutter?: keyof typeof STICKY_GUTTER;
  /** Kept for compatibility with existing callers; all variants use the unified liquid-glass chevron. */
  round?: boolean;
}) {
  const variant = round ? "round" : "arrow";

  const trailing =
    action ??
    (brand ? (
      <Image
        src="/logo/wordmark/purple.png"
        alt="Jumpa"
        width={96}
        height={20}
        priority
        className="h-5 w-24"
      />
    ) : null);

  const row = (
    <div className="relative flex h-11 items-center">
      {onBack ? (
        <BackButton onClick={onBack} variant={variant} />
      ) : (
        <BackLink href={back} variant={variant} />
      )}

      {center ? (
        <div className="pointer-events-auto absolute inset-x-12 flex items-center justify-center">
          {center}
        </div>
      ) : title ? (
        <h1
          className={`pointer-events-none absolute inset-x-11 text-center ${TITLE_STYLE[titleStyle]} ${
            titleWeight === "medium" ? "font-medium" : "font-semibold"
          }`}
        >
          {title}
        </h1>
      ) : null}

      <span className="ml-auto flex items-center">{trailing}</span>
    </div>
  );

  if (sticky) {
    return (
      <header
        className={`sticky top-0 z-20 bg-jumpa-white pt-[calc(env(safe-area-inset-top)+21px)] pb-2 ${STICKY_GUTTER[gutter]}`}
      >
        {row}
      </header>
    );
  }

  return <header>{row}</header>;
}
