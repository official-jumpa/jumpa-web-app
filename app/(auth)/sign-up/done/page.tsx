import type { Metadata } from "next";
import Image from "next/image";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthScreen } from "@/components/auth/auth-screen";
import { Button } from "@/components/ui/button";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";
import { AutoRedirectToHome } from "@/components/auth/auto-redirect-to-home";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function SignUpDonePage() {
  await guardAuthPage({ step: "done" });

  return (
    <AuthScreen
      header={<ScreenHeader back="/sign-up/pin/confirm" brand />}
      className="[--auth-pb:40px]"
      footer={
        <Button
          href="/home"
          replace
          variant="gradient"
          className="mt-8 h-12.5 cursor-pointer text-[15px]"
        >
          Go to home
        </Button>
      }
    >
      <AutoRedirectToHome delayMs={5000} />
      <div className="flex flex-1 flex-col items-center justify-center pb-6">
        {/* The export carries 85px of transparent glow below the badge. */}
        <Image
          src="/images/auth/verified-badge.svg"
          alt=""
          width={219}
          height={276}
          priority
          className="-mb-21.25"
        />

        <div className="flex flex-col items-center gap-2.5 text-center">
          <h1 className="text-[26px] leading-8 font-bold tracking-[-0.025em] text-jumpa-neutral-900">
            You’re all set
          </h1>
          <p className="max-w-[290px] text-sm leading-5 text-jumpa-grey-500">
            Your Jumpa account is ready. Send, swap, and manage your money
            across borders in one chat
          </p>
        </div>
      </div>
    </AuthScreen>
  );
}
