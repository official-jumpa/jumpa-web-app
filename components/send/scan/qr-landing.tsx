"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import { ConfirmRecipientSheet } from "@/components/send/scan/confirm-recipient-sheet";
import {
  type QrConfirmState,
  type QrRequest,
  saveQrPrefill,
  verifyJumpaRecipient,
} from "@/lib/jumpa-recipient";
import { normalizeJumpaTag } from "@/lib/qr-pay";

/** Confirms the recipient of a code that was scanned outside the app. */
export function QrLanding({ tag, amount, currency }: QrRequest) {
  const router = useRouter();
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const ownTag = normalizeJumpaTag(
    profile?.jumpaTag || auth?.user?.jumpaTag || "",
  );
  const [state, setState] = useState<QrConfirmState>({ status: "verifying" });

  useEffect(() => {
    let cancelled = false;
    void verifyJumpaRecipient({ tag, amount, currency }, ownTag).then(
      (next) => {
        if (!cancelled) setState(next);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [tag, amount, currency, ownTag]);

  return (
    <div className="min-h-dvh bg-jumpa-scan">
      <ConfirmRecipientSheet
        state={state}
        onClose={() => router.replace("/home")}
        onScanAgain={() => router.replace("/send/scan")}
        onContinue={(verified) => {
          saveQrPrefill(verified);
          router.replace("/send/jumpa");
        }}
      />
    </div>
  );
}
