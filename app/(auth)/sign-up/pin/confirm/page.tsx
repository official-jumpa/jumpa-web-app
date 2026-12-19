import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { ConfirmPinForm } from "@/components/auth/confirm-pin-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Confirm transaction PIN",
  description:
    "Re-enter your 4-digit transaction PIN to confirm it and secure your payments.",
  path: "/sign-up/pin/confirm",
  noIndex: true,
});

export default async function ConfirmPinPage() {
  await guardAuthPage({ step: "pin-confirm" });

  return (
    <AuthScreen
      header={<ScreenHeader back={SIGN_UP_FLOW.pin} brand />}
      className="[--auth-pb:11px]"
    >
      <AuthHeading title="Confirm transaction PIN">
        Re-enter your 4-digit PIN to confirm
      </AuthHeading>

      <ConfirmPinForm nextHref={SIGN_UP_FLOW.done} />
    </AuthScreen>
  );
}
