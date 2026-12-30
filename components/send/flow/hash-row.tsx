"use client";

import { toast } from "@/components/ui/toast";
import { copyText } from "@/lib/clipboard";
import { shortenAddress } from "@/lib/transfer";

/** Transaction hash on the crypto receipt, with a Copy button. */
export function HashRow({ hash }: { hash: string }) {
  const copy = async () => {
    if (await copyText(hash)) toast.success("Transaction hash copied");
    else toast.error("Couldn't copy", "Try again from More details.");
  };

  return (
    <div className="flex h-15.5 items-center justify-between gap-4 rounded-surface bg-jumpa-neutral-50 px-5">
      <span className="flex min-w-0 flex-col">
        <span className="text-xs leading-4.5 text-jumpa-plum-500">
          Transaction hash (TX Hash)
        </span>
        <span className="truncate text-sm leading-4.5 text-jumpa-black">
          {shortenAddress(hash, 6, 6)}
        </span>
      </span>
      <button
        type="button"
        onClick={copy}
        className="tap -mr-2 shrink-0 p-2 text-xs leading-4 font-semibold text-jumpa-primary-600 active:scale-95"
      >
        Copy
      </button>
    </div>
  );
}
