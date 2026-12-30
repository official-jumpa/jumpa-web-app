import type { CSSProperties, ReactNode, Ref } from "react";
import { BackDisc } from "@/components/send/flow/back-disc";
import { BalancePill } from "@/components/send/flow/balance-pill";
import { Button } from "@/components/ui/button";

/** The typed-in screen of the bank and crypto flows: heading, switch, fields, Continue. */
export function SendForm({
  title,
  subtitle,
  toggle,
  notice,
  fieldsRef,
  children,
  onBack,
  onContinue,
  held = false,
  balance,
  savedLabel,
  onSaved,
}: {
  title: string;
  subtitle: string;
  toggle: ReactNode;
  /** Sits above the fields, e.g. withdrawals being paused. */
  notice?: ReactNode;
  /** Scope to look for the first flagged field in. */
  fieldsRef: Ref<HTMLDivElement>;
  children: ReactNode;
  onBack: () => void;
  onContinue: () => void;
  /** Nothing can be sent right now, whatever is typed. */
  held?: boolean;
  balance: string | null;
  savedLabel: string;
  onSaved: () => void;
}) {
  return (
    <div className="relative flex min-h-dvh animate-fade flex-col px-6.25 pt-[calc(env(safe-area-inset-top)+2.875rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <div className="absolute top-[calc(env(safe-area-inset-top)+1.3125rem)] left-4">
        <BackDisc onClick={onBack} />
      </div>

      <div className="flex animate-rise flex-col items-center text-center">
        <h1 className="text-figure leading-8.5 font-bold tracking-jumpa-snug text-jumpa-plum-950">
          {title}
        </h1>
        <p className="mt-1 max-w-75 text-sm leading-4.5 text-jumpa-plum-500">
          {subtitle}
        </p>
      </div>

      <div
        className="stagger mt-8.25 flex animate-rise justify-center"
        style={{ "--i": 1 } as CSSProperties}
      >
        {toggle}
      </div>

      <div
        ref={fieldsRef}
        className="stagger mt-5.25 flex animate-rise flex-col gap-5"
        style={{ "--i": 2 } as CSSProperties}
      >
        {notice}
        {children}
      </div>

      <div
        className="stagger mt-10.5 flex animate-rise flex-col items-center"
        style={{ "--i": 3 } as CSSProperties}
      >
        <Button variant="send" size="send" disabled={held} onClick={onContinue}>
          Continue
        </Button>
        <div className="mt-7.5">
          <BalancePill value={balance} />
        </div>
        <button
          type="button"
          onClick={onSaved}
          className="tap mt-4 px-4 py-2.5 text-sm leading-4.5 font-medium tracking-jumpa-snug text-jumpa-primary-750 active:scale-95"
        >
          {savedLabel}
        </button>
      </div>
    </div>
  );
}
