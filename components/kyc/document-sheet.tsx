"use client";

import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons/check";
import { IdCardIcon } from "@/components/ui/icons/id-card";
import { KYC_DOCUMENTS, type KycDocument } from "@/lib/kyc";

/** Which ID the user is about to verify with. */
export function DocumentSheet({
  initialDocumentId,
  onClose,
  onContinue,
}: {
  initialDocumentId?: KycDocument["id"];
  onClose: () => void;
  onContinue: (document: KycDocument) => void;
}) {
  const [selected, setSelected] = useState<KycDocument>(
    () =>
      KYC_DOCUMENTS.find((d) => d.id === initialDocumentId) ?? KYC_DOCUMENTS[0],
  );

  return (
    <BottomSheet onClose={onClose} pb="pb-7">
      <h2 className="text-center text-lg leading-6 font-bold tracking-[-0.015em] text-jumpa-neutral-900">
        Select your ID document
      </h2>
      <p className="mt-1 text-center text-xs leading-4.5 text-jumpa-grey-500">
        Choose the government-issued ID you’d like to verify with
      </p>

      <ul className="mt-5 flex flex-col gap-2.5">
        {KYC_DOCUMENTS.map((document) => {
          const active = document.id === selected.id;
          return (
            <li key={document.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setSelected(document)}
                className={`tap flex h-14 w-full cursor-pointer items-center gap-3 rounded-[18px] border px-4 text-left transition-colors active:scale-[0.99] ${
                  active
                    ? "border-jumpa-primary-600 bg-[#f4ecff]"
                    : "border-[#ebe4f7] bg-[#faf8ff] hover:bg-[#f6f1ff]"
                }`}
              >
                <IdCardIcon
                  aria-hidden="true"
                  className="size-5.5 shrink-0 text-jumpa-primary-600"
                />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-jumpa-neutral-900">
                  {document.label}
                </span>
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                    active
                      ? "border-jumpa-primary-600 bg-jumpa-primary-600 text-jumpa-white"
                      : "border-[#d1c7e8] bg-jumpa-white"
                  }`}
                >
                  {active ? <CheckIcon className="size-3" /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-center text-[11px] leading-4 text-jumpa-neutral-400">
        Your details are secure and private
      </p>

      <Button
        variant="gradient"
        className="mt-4 h-12.5 w-full cursor-pointer text-[15px]"
        onClick={() => onContinue(selected)}
      >
        Continue
      </Button>
    </BottomSheet>
  );
}
