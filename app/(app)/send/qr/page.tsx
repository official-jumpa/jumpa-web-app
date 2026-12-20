"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import {
  QrConfirmSheet,
  type QrConfirmState,
} from "@/components/send/qr-confirm-sheet";
import type { JumpaRecipient } from "@/lib/jumpa-send";
import {
  formatJumpaHandle,
  normalizeJumpaTag,
  QR_PAY_PREFILL_KEY,
} from "@/lib/qr-pay";

function QrPayLandingInner() {
  const router = useRouter();
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const ownTag = normalizeJumpaTag(profile?.jumpaTag || auth?.user?.jumpaTag || "");
  const params = useSearchParams();
  const rawTag = params.get("tag") || params.get("to") || "";
  const rawAmount = params.get("amount") || "";
  const rawCurrency = (params.get("currency") || "NGN").toUpperCase();

  const [state, setState] = useState<QrConfirmState>(() => ({
    status: "verifying",
    handle: formatJumpaHandle(rawTag),
    amount: rawAmount || undefined,
    currency: rawCurrency,
  }));

  useEffect(() => {
    const tag = normalizeJumpaTag(rawTag);
    if (!tag) {
      router.replace("/send/scan");
      return;
    }

    if (ownTag && tag === ownTag) {
      setState({
        status: "error",
        message:
          "That's your own Jumpa QR code. Share it with someone else to receive payment.",
      });
      return;
    }

    let cancelled = false;
    const handle = formatJumpaHandle(tag);

    (async () => {
      try {
        const res = await fetch(
          `/api/v1/user/lookup?q=${encodeURIComponent(handle)}`,
          { cache: "no-store" },
        );
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;

        const list = Array.isArray(json.data)
          ? (json.data as JumpaRecipient[])
          : [];
        const exact =
          list.find(
            (r) => r.tag && normalizeJumpaTag(r.tag) === tag,
          ) ?? list[0];

        if (!res.ok || !exact) {
          setState({
            status: "error",
            message: json.error || `Could not find ${handle} on Jumpa.`,
          });
          return;
        }

        setState({
          status: "verified",
          recipient: exact,
          amount: rawAmount && Number(rawAmount) > 0 ? rawAmount : undefined,
          currency: rawCurrency,
        });
      } catch {
        if (!cancelled) {
          setState({
            status: "error",
            message: "Connection error while verifying recipient.",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ownTag, rawTag, rawAmount, rawCurrency, router]);

  const handleContinue = () => {
    if (state.status !== "verified") return;
    try {
      sessionStorage.setItem(
        QR_PAY_PREFILL_KEY,
        JSON.stringify({
          recipient: state.recipient,
          amount: state.amount ?? "",
          currency: state.currency,
        }),
      );
    } catch {}
    router.replace("/send/jumpa");
  };

  return (
    <div className="min-h-dvh bg-[#0B0B10]">
      <QrConfirmSheet
        state={state}
        onClose={() => router.replace("/home")}
        onContinue={handleContinue}
      />
    </div>
  );
}

export default function SendQrPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#0B0B10]" />}>
      <QrPayLandingInner />
    </Suspense>
  );
}
