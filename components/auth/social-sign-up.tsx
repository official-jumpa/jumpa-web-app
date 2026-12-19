"use client";

import Image from "next/image";
import { signIn } from "@/lib/auth-client";

export function SocialSignUp({
  label = "Or sign up with",
}: {
  label?: string;
}) {
  const handleGoogleSignIn = async () => {
    try {
      await signIn.social({
        provider: "google",
        callbackURL: "/api/auth/callback",
      });
    } catch (error) {
      console.error("[SocialSignUp] Google sign-in failed:", error);
    }
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-jumpa-neutral-200/80" />
        <span className="text-xs leading-4 font-medium text-jumpa-neutral-400">
          {label}
        </span>
        <span className="h-px flex-1 bg-jumpa-neutral-200/80" />
      </div>

      <button
        type="button"
        onClick={handleGoogleSignIn}
        className="tap flex h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-pill border border-jumpa-neutral-200 bg-jumpa-white shadow-[0_1px_2px_rgba(23,12,46,0.04)] transition-colors hover:bg-jumpa-neutral-50 active:scale-[0.98]"
      >
        <Image
          src="/images/auth/google.png"
          alt=""
          width={18}
          height={18}
          className="size-4.5 object-contain"
        />
        <span className="text-sm leading-4.5 font-medium text-jumpa-neutral-900">
          Continue with Google
        </span>
      </button>
    </div>
  );
}
