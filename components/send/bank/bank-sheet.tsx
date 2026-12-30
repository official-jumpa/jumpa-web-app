"use client";

import { useCallback, useEffect, useState } from "react";
import { BankLogo } from "@/components/send/flow/bank-logo";
import { ChoiceRow } from "@/components/send/flow/choice-row";
import { PickerSheet } from "@/components/send/flow/picker-sheet";
import { bankLabel } from "@/lib/bank-logos";
import { loadBankNames } from "@/lib/bank-names";

/** Rows drawn at a time: the lists run to about 800 banks. */
const PAGE = 40;

/** Pick the recipient's bank from those the payout network reaches. */
export function BankSheet({
  network,
  picked,
  onPick,
  onClose,
}: {
  network: string;
  picked: string;
  onPick: (bank: string) => void;
  onClose: () => void;
}) {
  const [banks, setBanks] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const [drawn, setDrawn] = useState(PAGE);

  useEffect(() => {
    let live = true;
    loadBankNames(network).then(
      (names) => live && setBanks(names),
      () => live && setBanks([]),
    );
    return () => {
      live = false;
    };
  }, [network]);

  const wanted = query.trim().toLowerCase();
  const found = (banks ?? []).filter(
    (name) =>
      !wanted ||
      name.toLowerCase().includes(wanted) ||
      bankLabel(name).toLowerCase().includes(wanted),
  );
  const hasMore = found.length > drawn;

  // The next page is drawn just before its place scrolls into view.
  const drawMore = useCallback((more: HTMLLIElement) => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setDrawn((count) => count + PAGE);
      },
      { rootMargin: "480px" },
    );
    observer.observe(more);
    return () => observer.disconnect();
  }, []);

  return (
    <PickerSheet
      title="Select Bank"
      tall
      search={{
        value: query,
        placeholder: "Search bank",
        onChange: (next) => {
          setQuery(next);
          setDrawn(PAGE);
        },
      }}
      onClose={onClose}
    >
      <ul className="flex flex-col gap-2">
        {found.slice(0, drawn).map((name) => (
          <li key={name}>
            <ChoiceRow
              size="sm"
              icon={<BankLogo name={name} />}
              title={bankLabel(name)}
              picked={name === picked}
              onPick={() => onPick(name)}
            />
          </li>
        ))}
        {hasMore ? (
          // Keyed by page so each new one is watched afresh.
          <li key={drawn} ref={drawMore} aria-hidden="true" className="h-13" />
        ) : null}
        {banks && found.length === 0 ? (
          <li className="py-10 text-center text-sm leading-5 text-jumpa-plum-500">
            {banks.length > 0
              ? `No bank matches “${query.trim()}”.`
              : "Couldn't load the banks. Check your connection and try again."}
          </li>
        ) : null}
      </ul>
    </PickerSheet>
  );
}
