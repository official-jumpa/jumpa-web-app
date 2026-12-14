"use client";

import { useId, useRef, useState } from "react";
import { CarrierDisc, NetworkPicker } from "@/components/bills/network-picker";
import { FieldError } from "@/components/ui/field-error";
import { ChevronRightIcon } from "@/components/ui/icons/chevron-right";
import { ContactIcon } from "@/components/ui/icons/contact";
import {
  type RecentBillNumber,
  useRecentBillNumbers,
} from "@/hooks/use-recent-bill-numbers";
import { detectCarrierFromPhone, getNetwork } from "@/lib/bills";
import { cn } from "@/lib/cn";
import { normalizeNigerianPhone } from "@/lib/validations/bills.validation";
import type { BillKind } from "@/models/BillPayment";

/** The Contact Picker API; only some browsers ship it, so it is checked on tap. */
type ContactsNavigator = Navigator & {
  contacts?: {
    select: (
      properties: "tel"[],
      options?: { multiple?: boolean },
    ) => Promise<{ tel?: string[] }[]>;
  };
};

/** Formats an 11-digit Nigerian number as `0801 234 5678` for display. */
function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return phone;
}

const CHEVRON = "size-5 shrink-0 text-jumpa-neutral-270";

/**
 * Carrier and number for a top-up. Typing a number picks its carrier, the caret
 * overrides it, a recent number fills both in one tap, and the contact disc
 * fills the number from the address book.
 */
export function BillPhoneField({
  phone,
  network,
  error,
  billKind,
  onPhoneChange,
  onNetworkChange,
}: {
  phone: string;
  network: string;
  /** The phone or network message, whichever needs fixing first. */
  error?: string;
  /** When set, lists the numbers last topped up with `AIRTIME` or `DATA`. */
  billKind?: BillKind;
  onPhoneChange: (next: string) => void;
  onNetworkChange: (next: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const recentsId = useId();
  const { recipients } = useRecentBillNumbers(billKind);
  // Shown until the chevron folds them away.
  const [recentsShown, setRecentsShown] = useState(true);
  const hasRecents = recipients.length > 0;
  const recentsOpen = hasRecents && recentsShown;

  const lastDetected = useRef<string | null>(detectCarrierFromPhone(phone));
  const current = phone ? normalizeNigerianPhone(phone) : "";

  const changePhone = (next: string) => {
    onPhoneChange(next);
    const detected = detectCarrierFromPhone(next);
    if (detected && detected !== lastDetected.current) {
      lastDetected.current = detected;
      onNetworkChange(detected);
    } else if (!next) {
      lastDetected.current = null;
    }
  };

  const selectRecent = (entry: RecentBillNumber) => {
    const carrier = entry.network || detectCarrierFromPhone(entry.phone);
    lastDetected.current = carrier || null;
    onPhoneChange(entry.phone);
    if (carrier) onNetworkChange(carrier);
  };

  const pickContact = async () => {
    const contacts = (navigator as ContactsNavigator).contacts;
    // No picker in this browser: the field is the next best place to go.
    if (!contacts) {
      input.current?.focus();
      return;
    }
    try {
      const [picked] = await contacts.select(["tel"]);
      const tel = picked?.tel?.[0];
      if (tel) changePhone(normalizeNigerianPhone(tel));
    } catch (err) {
      console.warn("[BillPhoneField] Contact picker closed:", err);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs leading-none font-medium tracking-jumpa-snug text-jumpa-ink-muted">
        Phone number
      </span>

      <div className="flex items-center gap-1.75">
        <NetworkPicker network={network} onChange={onNetworkChange} />

        <span className="flex h-14 min-w-0 flex-1 items-center gap-3.25 rounded-panel bg-jumpa-neutral-50 pr-4.5 pl-4.25">
          <input
            ref={input}
            value={phone}
            onChange={(event) => changePhone(event.target.value)}
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="0801 234 5678"
            aria-label="Phone number"
            aria-invalid={Boolean(error)}
            className="min-w-0 flex-1 bg-transparent text-sm leading-none tracking-jumpa-snug text-jumpa-ink caret-jumpa-primary-600 outline-none placeholder:text-jumpa-ink-subtle"
          />
          {hasRecents ? (
            // -m-1 widens the tap target without moving the chevron off the design's spot.
            <button
              type="button"
              aria-label="Recent numbers"
              aria-expanded={recentsOpen}
              aria-controls={recentsId}
              onClick={() => setRecentsShown((shown) => !shown)}
              className="tap -m-1 flex size-7 shrink-0 items-center justify-center rounded-full active:scale-95"
            >
              <ChevronRightIcon
                className={cn(
                  CHEVRON,
                  "transition-transform duration-300",
                  recentsOpen ? "-rotate-90" : "rotate-90",
                )}
              />
            </button>
          ) : (
            <ChevronRightIcon className={cn(CHEVRON, "rotate-90")} />
          )}
          <button
            type="button"
            aria-label="Choose from contacts"
            onClick={pickContact}
            className="tap flex h-8.75 w-8.5 shrink-0 items-center justify-center rounded-full bg-jumpa-lilac-100 text-jumpa-primary-600 active:scale-95"
          >
            <ContactIcon className="h-4.25 w-3.5" />
          </button>
        </span>
      </div>

      <FieldError>{error}</FieldError>

      {billKind ? (
        <RecentNumbers
          id={recentsId}
          open={recentsOpen}
          recipients={recipients}
          current={current}
          onSelect={selectRecent}
        />
      ) : null}
    </div>
  );
}

/**
 * The numbers last topped up, as one-tap chips that scroll sideways. Mounted
 * even when empty so the row eases open when the list arrives.
 */
function RecentNumbers({
  id,
  open,
  recipients,
  current,
  onSelect,
}: {
  id: string;
  open: boolean;
  recipients: RecentBillNumber[];
  /** The number in the field, normalised; its chip lights up. */
  current: string;
  onSelect: (entry: RecentBillNumber) => void;
}) {
  return (
    // -mt-2 cancels the field's gap so the folded row takes no room; -mx-5 lets the chips run to the screen edge past BillForm's gutter.
    <div
      id={id}
      inert={!open}
      className={cn(
        "-mx-5 -mt-2 grid transition-[grid-template-rows,opacity] duration-300 ease-(--ease-jumpa)",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <ul
          aria-label="Recent numbers"
          className="flex gap-2 overflow-x-auto px-5 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {recipients.map((entry) => {
            const active = current === entry.phone;
            return (
              <li key={entry.phone} className="shrink-0">
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(entry)}
                  className={cn(
                    "tap flex h-9 items-center gap-1.5 rounded-pill pr-3 pl-1.5 text-xs leading-none font-medium tracking-jumpa-snug whitespace-nowrap text-jumpa-ink active:scale-95",
                    active
                      ? "bg-jumpa-violet-25 inset-ring-[1.5px] inset-ring-jumpa-primary-600"
                      : "bg-jumpa-neutral-50",
                  )}
                >
                  <CarrierDisc network={getNetwork(entry.network)} size="xs" />
                  {formatPhoneDisplay(entry.phone)}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
