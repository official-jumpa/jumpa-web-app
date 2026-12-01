"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";

interface OnboardingStatus {
  hasPhone?: boolean;
  hasPassword: boolean;
  hasTag: boolean;
  hasPin: boolean;
  needsPinMigration?: boolean;
  nextRoute?: string;
  isComplete: boolean;
}

/**
 * Guard mounted in app/(auth)/layout.tsx to prevent authenticated users
 * from landing on signup or migration steps they have already completed.
 */
export function AuthStepGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, isPending } = useSession();

  const user = session?.user;
  const isAuthenticated = Boolean(user?.id);

  useEffect(() => {
    // Unauthenticated visitors can access all auth/signup pages freely
    if (isPending || !isAuthenticated || !user?.id) return;

    let active = true;

    async function verifyStep() {
      try {
        const res = await fetch("/api/v1/user/onboarding");
        if (!res.ok || !active) return;
        const json = await res.json().catch(() => ({}));
        const status: OnboardingStatus = json.data ?? json;

        // 0. Already has verified/skipped phone -> redirect away from /sign-up/phone
        // unless returning from the Naira account or referrals phone-verification flow.
        const onPhonePage = pathname?.startsWith("/sign-up/phone");
        const fromParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("from")
            : null;
        const allowReverify = fromParam === "bank" || fromParam === "referrals";
        if (onPhonePage && status.hasPhone && !allowReverify) {
          router.replace(status.nextRoute || "/home");
          return;
        }

        // 1. Already has password -> redirect away from /sign-up/password
        const onPasswordPage = pathname?.startsWith("/sign-up/password");
        if (onPasswordPage && status.hasPassword) {
          router.replace(status.nextRoute || "/home");
          return;
        }

        // 2. Already has wallet & pin -> redirect away from /sign-up/pin
        const onPinPage = pathname?.startsWith("/sign-up/pin");
        if (onPinPage && status.hasPin) {
          router.replace(status.nextRoute || "/home");
          return;
        }

        // 4. Doesn't need pin migration -> redirect away from /migrate-pin
        const onMigratePin = pathname?.startsWith("/migrate-pin");
        if (onMigratePin && !status.needsPinMigration) {
          router.replace("/home");
          return;
        }

        // 5. Already fully complete -> redirect away from /sign-in
        const onSignIn = pathname?.startsWith("/sign-in");
        if (onSignIn && status.isComplete) {
          router.replace("/home");
          return;
        }
      } catch (err) {
        console.error("[AuthStepGuard] Error verifying onboarding step:", err);
      }
    }

    verifyStep();

    return () => {
      active = false;
    };
  }, [isPending, isAuthenticated, user?.id, pathname, router]);

  return <>{children}</>;
}
