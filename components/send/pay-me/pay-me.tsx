"use client";

import { useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import { NoTagCard } from "@/components/send/pay-me/no-tag-card";
import { PayMeCard } from "@/components/send/pay-me/pay-me-card";
import {
  type PayMeAmount,
  SetAmountSheet,
} from "@/components/send/pay-me/set-amount-sheet";
import { DiscAction } from "@/components/send/scan/disc-action";
import { QrTilesIcon } from "@/components/ui/icons/qr-tiles";
import { getCountryFlagCode } from "@/lib/countries";

/** The user's own code for someone else to scan, with an optional amount in it. */
export function PayMe({ onScan }: { onScan: () => void }) {
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const user = auth?.user;
  const [request, setRequest] = useState<PayMeAmount | null>(null);
  const [editing, setEditing] = useState(false);

  const tag = profile?.jumpaTag || user?.jumpaTag || "";
  const name = (
    profile?.name ||
    user?.name ||
    profile?.nickname ||
    user?.nickname ||
    user?.email?.split("@")[0] ||
    "Jumpa user"
  ).toUpperCase();

  return (
    <div className="fit-h-183/65 min-h-0 flex-1">
      <div className="flex h-full animate-rise flex-col items-center px-5 pt-5.25 pb-[max(calc(var(--spacing)*6),env(safe-area-inset-bottom))]">
        {tag ? (
          <PayMeCard
            tag={tag}
            name={name}
            flagCode={getCountryFlagCode(profile?.country || user?.country)}
            request={request}
            onSetAmount={() => setEditing(true)}
          />
        ) : (
          <NoTagCard />
        )}
        <span className="min-h-4 max-h-10.5 flex-1" />
        <DiscAction
          icon={<QrTilesIcon className="size-4" />}
          label="Scan"
          onClick={onScan}
        />
      </div>

      {editing ? (
        <SetAmountSheet
          value={request}
          onApply={(next) => {
            setRequest(next);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </div>
  );
}
