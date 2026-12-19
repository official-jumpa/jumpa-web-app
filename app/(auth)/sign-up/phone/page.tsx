import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { PhoneForm } from "@/components/auth/phone-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Verify your mobile number",
  description:
    "Add your phone number so Jumpa can send you a verification code and secure your account.",
  path: "/sign-up/phone",
  noIndex: true,
});

interface SignUpPhonePageProps {
  searchParams?: Promise<{ from?: string }>;
}

export default async function SignUpPhonePage({
  searchParams,
}: SignUpPhonePageProps = {}) {
  const resolvedParams = searchParams ? await searchParams : {};
  await guardAuthPage({ step: "phone", searchParams: resolvedParams });

  const backHref =
    resolvedParams.from === "profile"
      ? "/profile"
      : resolvedParams.from === "bank"
        ? "/ngn-account"
        : SIGN_UP_FLOW.verifyEmail;

  return (
    <AuthScreen
      header={<ScreenHeader back={backHref} brand />}
      className="[--auth-gap:22px] [--auth-pb:36px]"
    >
      <div className="flex w-full flex-col gap-6">
        <AuthHeading title="Add your phone number">
          We’ll send a 6-digit code to verify your number
        </AuthHeading>

        <PhoneForm nextHref={SIGN_UP_FLOW.verifyPhone} />
      </div>
    </AuthScreen>
  );
}
