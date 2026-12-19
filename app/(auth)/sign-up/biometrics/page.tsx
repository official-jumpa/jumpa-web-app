import type { Metadata } from "next";
import Image from "next/image";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { Button } from "@/components/ui/button";
import { pageMetadata } from "@/lib/seo";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Turn on biometrics",
  description:
    "Use Face ID or your fingerprint to unlock Jumpa and approve payments faster.",
  path: "/sign-up/biometrics",
  noIndex: true,
});

export default async function BiometricsPage() {
  await guardAuthPage({ step: "biometrics" });

  return (
    <AuthScreen
      header={<ScreenHeader back="/sign-up/pin/confirm" brand />}
      footer={
        <div className="mt-8 flex flex-col gap-2.5">
          <Button
            href="/sign-up/done"
            variant="gradient"
            className="h-12.5 text-[15px]"
          >
            Enable biometrics
          </Button>
          <Button
            href="/sign-up/done"
            variant="softStrong"
            className="h-12.5 text-[15px] font-semibold"
          >
            I’ll do this later
          </Button>
        </div>
      }
      className="relative isolate [--auth-gap:16px] [--auth-pb:28px]"
    >
      {/* Full-bleed backdrop. `fill` + `object-cover` bounds it to this box;
          `width`/`height` would size it from the image and overflow the screen. */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <Image
          src="/images/auth/biometric-stage.webp"
          alt=""
          fill
          priority
          sizes="500px"
          className="object-cover"
        />
      </div>

      <AuthHeading title="Turn on biometrics">
        Unlock Jumpa and approve payments faster with Face ID or Touch ID
      </AuthHeading>
    </AuthScreen>
  );
}
