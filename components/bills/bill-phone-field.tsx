"use client";

import Image from "next/image";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { NetworkPicker } from "@/components/bills/network-picker";
import { FieldError } from "@/components/ui/field-error";
import { CheckIcon } from "@/components/ui/icons/check";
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

/**
 * Carrier and number for a top-up. Typing a number picks its carrier, the caret
 * overrides it, the down-chevron opens recent recipients, and the contact disc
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
  /** When set, enables the recent-numbers dropdown scoped to `AIRTIME` or `DATA`. */
  billKind?: BillKind;
  onPhoneChange: (next: string) => void;
  onNetworkChange: (next: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dropdownRoot = useRef<HTMLDivElement>(null);
  const dropdownTrigger = useRef<HTMLButtonElement>(null);
  const dropdownList = useRef<HTMLDivElement>(null);
  const dropdownId = useId();

  const [recentOpen, setRecentOpen] = useState(false);
  const { recipients, loading: recentLoading } = useRecentBillNumbers(billKind);

  const lastDetected = useRef<string | null>(detectCarrierFromPhone(phone));
  const normalizedCurrent = phone ? normalizeNigerianPhone(phone) : "";

  useEffect(() => {
    if (!recentOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!dropdownRoot.current?.contains(event.target as Node)) {
        setRecentOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [recentOpen]);

  const closeDropdown = () => {
    setRecentOpen(false);
    dropdownTrigger.current?.focus({ preventScroll: true });
  };

  const onDropdownKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      closeDropdown();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const options = [
      ...(dropdownList.current?.querySelectorAll<HTMLElement>(
        '[role="option"]',
      ) ?? []),
    ];
    if (options.length === 0) return;
    const at = options.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    options[(at + step + options.length) % options.length]?.focus();
  };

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
    setRecentOpen(false);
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

        <div ref={dropdownRoot} className="relative min-w-0 flex-1">
          <span className="flex h-14 w-full items-center gap-2.5 rounded-panel bg-jumpa-neutral-50 pr-3.5 pl-4.25">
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
            {billKind ? (
              <button
                ref={dropdownTrigger}
                type="button"
                aria-label="Recent phone numbers"
                aria-haspopup="listbox"
                aria-expanded={recentOpen}
                aria-controls={dropdownId}
                onClick={() => setRecentOpen((current) => !current)}
                className="tap flex size-7 shrink-0 items-center justify-center rounded-full text-jumpa-neutral-270 hover:bg-jumpa-neutral-100/80 active:scale-95"
              >
                <ChevronRightIcon
                  className={cn(
                    "size-5 transition-transform duration-200",
                    recentOpen ? "-rotate-90" : "rotate-90",
                  )}
                />
              </button>
            ) : (
              <ChevronRightIcon className="size-5 shrink-0 rotate-90 text-jumpa-neutral-270" />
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

          {billKind && recentOpen ? (
            <div
              ref={dropdownList}
              id={dropdownId}
              role="listbox"
              aria-label="Recent phone numbers"
              onKeyDown={onDropdownKey}
              className="absolute top-full right-0 left-0 z-20 mt-2 flex origin-top animate-pop-in flex-col rounded-panel bg-jumpa-white p-1.5 shadow-jumpa-toast ring-1 ring-jumpa-black/6"
            >
              <span className="px-2.5 pt-1.5 pb-1 text-[11px] leading-none font-medium text-jumpa-ink-muted">
                Recent numbers
              </span>

              {recentLoading ? (
                <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-jumpa-ink-muted">
                  <span className="size-3.5 animate-spin rounded-full border-2 border-jumpa-primary-600 border-t-transparent" />
                  <span>Loading recent numbers…</span>
                </div>
              ) : recipients.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-jumpa-ink-muted">
                  No recent numbers yet
                </div>
              ) : (
                recipients.map((entry) => {
                  const carrier = getNetwork(entry.network);
                  const active = normalizedCurrent === entry.phone;
                  return (
                    <button
                      key={entry.phone}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => selectRecent(entry)}
                      className={cn(
                        "tap flex h-11 w-full items-center gap-2.5 rounded-tile px-2.5 text-left outline-none",
                        active
                          ? "bg-jumpa-primary-50"
                          : "hover:bg-jumpa-neutral-50 focus-visible:bg-jumpa-neutral-50",
                      )}
                    >
                      <span
                        style={{ backgroundColor: carrier?.tint }}
                        className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-jumpa-neutral-50"
                      >
                        {carrier ? (
                          <Image
                            src={carrier.logo}
                            alt=""
                            width={28}
                            height={28}
                            className={
                              carrier.tint
                                ? "size-4 object-contain"
                                : "size-full object-cover"
                            }
                          />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm leading-none font-medium tracking-jumpa-snug text-jumpa-ink">
                        {formatPhoneDisplay(entry.phone)}
                      </span>
                      {active ? (
                        <CheckIcon className="size-4 shrink-0 text-jumpa-primary-600" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      </div>

      <FieldError>{error}</FieldError>
    </div>
  );
}
