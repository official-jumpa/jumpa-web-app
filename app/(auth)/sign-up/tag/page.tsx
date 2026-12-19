import type { Metadata } from "next";
import { ScreenHeader } from "@/components/ui/screen-header";
import { AuthHeading, AuthScreen } from "@/components/auth/auth-screen";
import { JumpaTagForm } from "@/components/auth/jumpa-tag-form";
import { pageMetadata } from "@/lib/seo";
import { SIGN_UP_FLOW } from "@/lib/sign-up";
import { guardAuthPage } from "@/lib/auth/auth-page-guard";

export const metadata: Metadata = pageMetadata({
  title: "Pick your Jumpa Tag",
  description:
    "Choose your Jumpa Tag, the unique handle people use to find you and pay you.",
  path: "/sign-up/tag",
  noIndex: true,
});

export default async function JumpaTagPage() {
  await guardAuthPage({ step: "tag" });

  return (
    <AuthScreen
      header={<ScreenHeader back={SIGN_UP_FLOW.confirmPassword} brand />}
      className="[--auth-pb:52px]"
    >
      <div className="flex flex-1 flex-col gap-6">
        <AuthHeading title="Pick your Jumpa tag">
          Your unique handle so friends can find and pay you instantly
        </AuthHeading>

        <JumpaTagForm nextHref={SIGN_UP_FLOW.pin} />
      </div>
    </AuthScreen>
  );
}
