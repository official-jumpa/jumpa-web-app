"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { CloseIcon } from "@/components/ui/icons/close";
import {
  JUMPA_SEND_ASSETS,
  type JumpaRecipient,
  recipientHandle,
} from "@/lib/jumpa-send";

export type QrConfirmState =
  | { status: "verifying"; handle: string; amount?: string; currency?: string }
  | {
      status: "verified";
      recipient: JumpaRecipient;
      amount?: string;
      currency: string;
    }
  | { status: "error"; message: string };

function currencyIconFor(code?: string): string | null {
  if (!code) return null;
  const match = JUMPA_SEND_ASSETS.find(
    (a) => a.code.toUpperCase() === code.toUpperCase(),
  );
  return match?.icon ?? null;
}

/**
 * Clean recipient confirmation sheet: recipient avatar, Jumpa mark, and
 * real token/currency icons (USDC, NGN, USD) without cluttered label icons.
 */
export function QrConfirmSheet({
  state,
  onClose,
  onContinue,
}: {
  state: QrConfirmState;
  onClose: () => void;
  onContinue: () => void;
}) {
  const isVerifying = state.status === "verifying";
  const isVerified = state.status === "verified";
  const currencyIcon = isVerified
    ? currencyIconFor(state.currency)
    : currencyIconFor(state.status === "verifying" ? state.currency : undefined);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm recipient"
      className="fixed inset-0 z-50 mx-auto flex max-w-app items-end justify-center bg-black/50"
    >
      <div className="w-full animate-in rounded-t-[28px] bg-jumpa-white px-5.5 pt-5 pb-[calc(env(safe-area-inset-bottom)+24px)] shadow-2xl slide-in-from-bottom-6 duration-200">
        {/* Top-right circular close button */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="tap flex size-10 items-center justify-center rounded-full bg-[#f4f1fa] text-jumpa-ink active:scale-95"
          >
            <CloseIcon className="size-4.5" />
          </button>
        </div>

        <h2 className="mt-2 text-center text-[22px] leading-7 font-bold tracking-[-0.02em] text-[#140B29]">
          Confirm recipient
        </h2>

        {isVerifying ? (
          <p className="mt-1.5 text-center text-sm font-medium text-jumpa-neutral-425">
            Verifying account...
          </p>
        ) : state.status === "error" ? (
          <p className="mt-1.5 text-center text-sm font-medium text-jumpa-danger">
            {state.message}
          </p>
        ) : null}

        {/* Clean Details Card — icons only on brand & token values */}
        {state.status !== "error" ? (
          <div className="mt-5 flex flex-col gap-3.5 rounded-2xl bg-[#f7f5fb] px-4.5 py-4.5">
            <Row
              label="Account holder"
              value={isVerified ? state.recipient.name : undefined}
              loading={isVerifying}
              skeletonWidth="w-28"
            />
            <Row
              label="Bank"
              value={isVerified ? "Jumpa wallet" : undefined}
              loading={isVerifying}
              skeletonWidth="w-24"
            />
            <Row
              label="Jumpa Tag"
              value={isVerified ? recipientHandle(state.recipient) : undefined}
              loading={isVerifying}
              skeletonWidth="w-28"
            />
            <Row
              label="Currency"
              value={
                isVerified ? (
                  <span className="inline-flex items-center gap-1.5">
                    {currencyIcon ? (
                      <Image
                        src={currencyIcon}
                        alt=""
                        width={18}
                        height={18}
                        unoptimized
                        className="size-4.5 rounded-full object-cover"
                      />
                    ) : null}
                    {state.currency}
                  </span>
                ) : undefined
              }
              loading={isVerifying}
              skeletonWidth="w-16"
            />
            {isVerified && state.amount ? (
              <Row
                label="Amount"
                value={
                  <span className="inline-flex items-center gap-1.5">
                    {currencyIcon ? (
                      <Image
                        src={currencyIcon}
                        alt=""
                        width={18}
                        height={18}
                        unoptimized
                        className="size-4.5 rounded-full object-cover"
                      />
                    ) : null}
                    {Number(state.amount).toLocaleString("en-US")}
                  </span>
                }
                loading={false}
                skeletonWidth="w-20"
              />
            ) : null}
          </div>
        ) : null}

        <div className="mt-6">
          {state.status === "error" ? (
            <button
              type="button"
              onClick={onClose}
              className="tap flex h-13 w-full items-center justify-center rounded-pill bg-jumpa-primary-600 text-[15px] font-semibold text-jumpa-alt-400 active:scale-[0.98]"
            >
              Scan again
            </button>
          ) : (
            <button
              type="button"
              disabled={!isVerified}
              onClick={onContinue}
              className={`tap flex h-13 w-full items-center justify-center rounded-pill text-[15px] font-semibold transition-colors active:scale-[0.98] ${
                isVerified
                  ? "bg-jumpa-primary-600 text-jumpa-alt-400"
                  : "cursor-not-allowed bg-[#e4e1ea] text-[#9b96a8]"
              }`}
            >
              Continue
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  loading,
  skeletonWidth,
}: {
  label: string;
  value?: ReactNode;
  loading: boolean;
  skeletonWidth: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm font-normal text-jumpa-neutral-425">
        {label}
      </span>
      {loading ? (
        <span
          className={`h-4 ${skeletonWidth} animate-pulse rounded-pill bg-[#e5e2ec]`}
        />
      ) : (
        <span className="truncate text-right text-sm font-semibold text-[#140B29]">
          {value}
        </span>
      )}
    </div>
  );
}
