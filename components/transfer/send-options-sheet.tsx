"use client";

import { ChooserSheet } from "@/components/transfer/chooser-sheet";
import {
  SEND_OPTIONS,
  type SendOption,
} from "@/components/transfer/send-options";

/** Raised by Send on the home hero. */
export function SendOptionsSheet({
  onClose,
  options = SEND_OPTIONS,
  onNavigate,
}: {
  onClose: () => void;
  options?: SendOption[];
  onNavigate?: (href: string) => void;
}) {
  return (
    <ChooserSheet
      title="Send money"
      options={options}
      onClose={onClose}
      onNavigate={onNavigate}
    />
  );
}
