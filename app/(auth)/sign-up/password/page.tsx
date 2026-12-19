import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { LoginPasswordForm } from "@/components/auth/login-password-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Set login password",
  description: "Choose the 6-digit password you'll use to sign in to Jumpa.",
  path: "/sign-up/password",
  noIndex: true,
});

export default async function SetLoginPasswordPage() {
  await guardAuthPage({ step: "password" });

  return (
    <AuthScreen
      header={<ScreenHeader back={SIGN_UP_FLOW.verifyPhone} brand />}
      className="[--auth-pb:11px]"
    >
      <AuthHeading title="Set login password">
        Create a 6-digit password. Avoid simple ones like 123456
      </AuthHeading>

      <LoginPasswordForm nextHref={SIGN_UP_FLOW.confirmPassword} />
    </AuthScreen>
  );
}
