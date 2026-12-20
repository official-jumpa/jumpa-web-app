"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SheetPortal } from "@/components/ui/sheet-portal";
import { FIELD_LABEL, FIELD_PILL } from "@/components/ui/text-field";
import { cn } from "@/lib/cn";
import { extractJumpaHandle, formatJumpaTag } from "@/lib/jumpa-tag";
import {
  checkTagAvailability,
  isValidTag,
  normaliseTag,
  SIGN_UP_KEYS,
  TAG_MIN_LENGTH,
  type TagAvailability,
  writeSignUpValue,
} from "@/lib/sign-up";

/** Let typing settle before asking whether a tag is free. */
const SETTLE_MS = 400;

/** The canonical form the rest of the app prints, e.g. `@name.jumpa`. */
function fullTag(handle: string) {
  return formatJumpaTag(handle);
}

/** One free handle. Green confirmation pill when current handle is free; tappable pill for alternatives. */
function AvailabilityChip({
  handle,
  onPick,
}: {
  handle: string;
  onPick?: () => void;
}) {
  if (!onPick) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#bbf7d0] bg-[#ecfdf5] px-3 py-1.5 text-xs leading-4 font-medium text-[#15803d]">
        <span aria-hidden="true">✓</span>
        <span>@{handle} is available</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onPick}
      className="tap inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#ebe4f7] bg-[#faf8ff] px-3 py-1.5 text-xs leading-4 font-medium text-jumpa-neutral-900 transition-colors hover:bg-[#f2ebff] active:scale-95"
    >
      <span className="text-jumpa-primary-600">@</span>
      <span>{handle}</span>
    </button>
  );
}

/** Tag entry with live availability, then the confirmation sheet. */
export function JumpaTagForm({
  nextHref,
  onComplete,
  onClose,
  initialHandle,
  check = checkTagAvailability,
  claim,
}: {
  nextHref?: string;
  onComplete?: (fullTag: string) => void;
  onClose?: () => void;
  initialHandle?: string;
  /** Asks whether a handle is free; the signed-in account's check by default. */
  check?: (handle: string) => Promise<TagAvailability>;
  /** Saves the handle in place of the account route; throws a message to show. */
  claim?: (handle: string) => Promise<void>;
}) {
  const router = useRouter();
  const [handle, setHandle] = useState(() =>
    initialHandle ? normaliseTag(extractJumpaHandle(initialHandle)) : ""
  );
  const [availability, setAvailability] = useState<TagAvailability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const ready = isValidTag(handle);

  useEffect(() => {
    if (!ready) {
      setAvailability(null);
      return;
    }

    // Drops a reply that lands after the user has typed on.
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await check(handle);
      if (!cancelled) setAvailability(result);
    }, SETTLE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [handle, ready, check]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (!ready) {
      setError(`Use at least ${TAG_MIN_LENGTH} letters, numbers, or underscores`);
      return;
    }
    if (availability && !availability.available) {
      setError("That tag is taken. Pick one of the suggestions below");
      return;
    }

    setError(null);
    setConfirming(true);
  };

  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setClaiming(true);
    setClaimError(null);
    if (claim) {
      try {
        await claim(handle);
      } catch (e) {
        setClaimError(
          ((e as Error).message || "Failed to claim tag. Try again").replace(
            /\.+$/,
            "",
          ),
        );
        setClaiming(false);
        return;
      }
      setClaiming(false);
      setConfirming(false);
      onComplete?.(fullTag(handle));
      onClose?.();
      return;
    }
    try {
      const res = await fetch("/api/v1/user/tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: handle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClaimError(
          (data.error || "Failed to claim tag. Try again").replace(/\.+$/, ""),
        );
        setClaiming(false);
        return;
      }

      writeSignUpValue(SIGN_UP_KEYS.tag, fullTag(handle));
      setClaiming(false);
      setConfirming(false);
      if (onComplete) {
        onComplete(fullTag(handle));
        onClose?.();
      } else {
        const destination =
          data.data?.nextRoute || data.nextRoute || nextHref || "/home";
        router.push(destination);
      }
    } catch {
      setClaimError("Network error. Try again");
      setClaiming(false);
    }
  };

  // Their own tag when it is free, otherwise the alternatives.
  const chips = availability
    ? availability.available
      ? [handle]
      : availability.suggestions
    : [];

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col gap-1.5">
            <span className={FIELD_LABEL}>Jumpa tag</span>
            <span
              className={cn(
                FIELD_PILL,
                "h-12.5",
                error &&
                  "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "shrink-0 text-[15px] font-semibold",
                  error ? "text-jumpa-danger" : "text-jumpa-primary-600",
                )}
              >
                @
              </span>
              <input
                type="text"
                name="jumpaTag"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="yourname"
                value={handle}
                aria-invalid={Boolean(error) || undefined}
                onChange={(event) => {
                  setHandle(normaliseTag(event.target.value));
                  if (error) setError(null);
                }}
                className="min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400"
              />
              {handle ? (
                <span className="shrink-0 text-xs font-medium text-jumpa-neutral-400">
                  .jumpa
                </span>
              ) : null}
            </span>
          </label>

          {error ? (
            <p role="alert" className="pl-1 text-xs leading-4 font-medium text-jumpa-danger">
              {error}
            </p>
          ) : !chips.length ? (
            <p className="pl-1 text-xs leading-4 text-jumpa-grey-500">
              Use 3–20 letters, numbers, or underscores
            </p>
          ) : null}
        </div>

        {chips.length ? (
          <div className="flex flex-wrap gap-2">
            {chips.map((option) => (
              <AvailabilityChip
                key={option}
                handle={option}
                onPick={
                  option === handle ? undefined : () => setHandle(option)
                }
              />
            ))}
          </div>
        ) : null}

        <Button
          type="submit"
          variant="gradient"
          className="h-12.5 cursor-pointer text-[15px]"
        >
          Continue
        </Button>
      </form>

      {confirming ? (
        <SheetPortal onClose={() => !claiming && setConfirming(false)}>
          <div className="flex flex-col items-center gap-5 pt-1">
            <div className="flex flex-col items-center gap-2 text-center">
              <h2 className="text-[21px] leading-6.5 font-bold tracking-[-0.02em] text-jumpa-neutral-900">
                Confirm your Jumpa tag
              </h2>
              <p className="max-w-[300px] text-sm leading-5.5 text-jumpa-grey-500">
                Anyone can use{" "}
                <span className="inline-flex items-center rounded-full border border-[#e6d8ff] bg-[#f6f0ff] px-2.5 py-0.5 font-semibold text-jumpa-primary-600">
                  {fullTag(handle)}
                </span>{" "}
                to find and send you money
              </p>
            </div>

            {claimError && (
              <p role="alert" className="text-center text-xs font-medium text-jumpa-danger">
                {claimError}
              </p>
            )}

            <div className="flex w-full flex-col items-center gap-3">
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={claiming}
                variant="gradient"
                className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
              >
                {claiming ? "Claiming tag..." : "Claim tag"}
              </Button>
              <button
                type="button"
                disabled={claiming}
                onClick={() => setConfirming(false)}
                className="tap cursor-pointer py-1 text-sm font-medium text-jumpa-grey-500 transition-colors hover:text-jumpa-neutral-900 disabled:opacity-50"
              >
                Edit tag
              </button>
            </div>
          </div>
        </SheetPortal>
      ) : null}
    </>
  );
}
