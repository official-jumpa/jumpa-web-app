import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { VerifyCodeForm } from "@/components/auth/verify-code-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Enter verification code",
  description:
    "Enter the 6-digit code we emailed you to verify your Jumpa account.",
  path: "/sign-up/verify-code",
  noIndex: true,
});

export default async function VerifyCodePage() {
  await guardAuthPage({ step: "verify-code" });

  return (
    <AuthScreen
      header={<ScreenHeader back={SIGN_UP_FLOW.email} brand />}
      className="[--auth-pb:11px]"
    >
      <AuthHeading title="Enter verification code">
        We sent a 6-digit code to your email. Enter it below to continue
      </AuthHeading>

      <VerifyCodeForm nextHref={SIGN_UP_FLOW.phone} />
    </AuthScreen>
  );
}
