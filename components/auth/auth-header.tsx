import Image from "next/image";
import type { ReactNode } from "react";
import { BackLink } from "@/components/ui/back-link";

/** Liquid-glass back chevron and wordmark. `action` takes the wordmark's place when given. */
export function AuthHeader({
  backHref,
  action,
}: {
  backHref: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex h-11 items-center justify-between">
      <BackLink href={backHref} />
      {action ?? (
        /* Alpha-trimmed — the raw logo is half transparent padding. */
        <Image
          src="/logo/wordmark/purple.png"
          alt="Jumpa"
          width={96}
          height={20}
          priority
          className="h-5 w-24"
        />
      )}
    </header>
  );
}

/** Liquid-glass circular back button with a centred title. */
export function AuthTitleBar({
  backHref,
  title,
}: {
  backHref: string;
  title: string;
}) {
  return (
    <header className="flex h-11 items-center">
      <BackLink href={backHref} />
      {/* A bar label, not the page title. */}
      <p className="flex-1 text-center text-base leading-4.5 font-medium text-jumpa-neutral-900">
        {title}
      </p>
      {/* Balances the back button. */}
      <div className="size-10" aria-hidden />
    </header>
  );
}
