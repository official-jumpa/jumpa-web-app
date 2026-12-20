"use client";

import { useRouter } from "next/navigation";
import { ChooserSheet } from "@/components/transfer/chooser-sheet";
import {
  RECEIVE_OPTIONS,
  type ReceiveOption,
} from "@/components/transfer/receive-options";

/** Fiat or crypto, raised from the home hero. A tap on a row goes straight there. */
export function ReceiveOptionsSheet({
  onClose,
  options = RECEIVE_OPTIONS,
  onNavigate,
}: {
  onClose: () => void;
  options?: ReceiveOption[];
  /** Takes over navigation, for a host that keeps its own stack. */
  onNavigate?: (href: string) => void;
}) {
  const router = useRouter();

  return (
    <ChooserSheet
      title="Add money"
      options={options}
      onClose={onClose}
      onNavigate={onNavigate ?? ((href) => router.push(href))}
    />
  );
}
