import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { LoginPasswordForm } from "@/components/auth/login-password-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Confirm login password",
  description:
    "Re-enter your 6-digit login password to confirm it and continue setting up your wallet.",
  path: "/sign-up/password/confirm",
  noIndex: true,
});

export default async function ConfirmLoginPasswordPage() {
  await guardAuthPage({ step: "password-confirm" });

  return (
    <AuthScreen
      header={<ScreenHeader back={SIGN_UP_FLOW.password} brand />}
      className="[--auth-pb:11px]"
    >
      <AuthHeading title="Confirm login password">
        Re-enter your 6-digit password to confirm
      </AuthHeading>

      <LoginPasswordForm nextHref={SIGN_UP_FLOW.pin} confirm />
    </AuthScreen>
  );
}
