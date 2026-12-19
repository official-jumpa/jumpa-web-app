import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { SignUpCountryField } from "@/components/auth/sign-up-country-field";
import { SocialSignUp } from "@/components/auth/social-sign-up";
import { pageMetadata } from "@/lib/seo";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Create account",
  description:
    "Create your free Jumpa account. Set up your wallet in minutes and start moving money across currencies and chains.",
  path: "/sign-up",
});

export default async function SignUpPage() {
  await guardAuthPage({ step: "sign-up" });

  return (
    <AuthScreen
      header={<ScreenHeader back="/onboarding" brand />}
      className="[--auth-gap:22px] [--auth-pb:36px]"
    >
      <div className="flex flex-col items-center gap-6">
        <div className="flex w-full flex-col gap-6">
          <AuthHeading title="Create account">
            We’ll send a verification code to your email
          </AuthHeading>

          <div className="flex flex-col gap-4">
            <SignUpCountryField />
            <Suspense fallback={<div className="h-28 w-full animate-pulse rounded-card bg-jumpa-neutral-50" />}>
              <EmailAuthForm nextHref="/sign-up/verify-code" showReferralField />
            </Suspense>
          </div>
        </div>

        <SocialSignUp label="Or sign up with" />

        <p className="text-[13px] font-medium text-jumpa-grey-500">
          Have an account?{" "}
          <Link prefetch href="/sign-in" className="font-semibold text-jumpa-primary-600">
            Sign in
          </Link>
        </p>
      </div>
    </AuthScreen>
  );
}
