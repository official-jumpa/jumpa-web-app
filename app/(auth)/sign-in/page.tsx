import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { EmailAuthForm } from "@/components/auth/email-auth-form";
import { SocialSignUp } from "@/components/auth/social-sign-up";
import { pageMetadata } from "@/lib/seo";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Sign in",
  description:
    "Sign in to your Jumpa wallet. Access your balances, send money, and manage your crypto, all in one place.",
  path: "/sign-in",
});

export default async function SignInPage() {
  await guardAuthPage({ step: "sign-in" });

  return (
    <AuthScreen
      header={<ScreenHeader back="/onboarding" brand />}
      className="[--auth-gap:22px] [--auth-pb:36px]"
    >
      <div className="flex flex-col items-center gap-6">
        <div className="flex w-full flex-col gap-6">
          <AuthHeading title="Welcome back">
            Sign in to continue from where you left off.
          </AuthHeading>

          <Suspense fallback={<div className="h-28 w-full animate-pulse rounded-card bg-jumpa-neutral-50" />}>
            <EmailAuthForm nextHref="/sign-up/verify-code" />
          </Suspense>
        </div>

        <SocialSignUp label="Or sign in with" />

        <p className="text-[13px] font-medium text-jumpa-grey-500">
          Don’t have an account?{" "}
          <Link prefetch href="/sign-up" className="font-semibold text-jumpa-primary-600">
            Sign up
          </Link>
        </p>
      </div>
    </AuthScreen>
  );
}
