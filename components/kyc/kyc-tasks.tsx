"use client";

import type { ComponentType, SVGProps } from "react";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons/check";
import { CircleUserIcon } from "@/components/ui/icons/circle-user";
import { FaceIdIcon } from "@/components/ui/icons/face-id";
import { IdCardIcon } from "@/components/ui/icons/id-card";
import { RefreshIcon } from "@/components/ui/icons/refresh";
import { SealAlertIcon } from "@/components/ui/icons/seal-alert";
import { KYC_TASKS, type KycDocument, type KycTask } from "@/lib/kyc";

const ICONS: Record<KycTask, ComponentType<SVGProps<SVGSVGElement>>> = {
  details: CircleUserIcon,
  document: IdCardIcon,
  selfie: FaceIdIcon,
};

export function KycTasks({
  done,
  detailsSummary,
  document,
  hasSelfie,
  isSubmitting,
  isPendingVerification,
  pendingCooldownSeconds,
  apiError,
  onSelectTask,
  onContinue,
}: {
  done: readonly KycTask[];
  detailsSummary?: string | null;
  document: KycDocument;
  hasSelfie?: boolean;
  isSubmitting?: boolean;
  isPendingVerification?: boolean;
  pendingCooldownSeconds?: number;
  apiError?: string | null;
  onSelectTask: (task: KycTask) => void;
  onContinue: () => void;
}) {
  const hasDetails = done.includes("details");
  const hasDoc = done.includes("document");
  const hasSelfieTask = done.includes("selfie");
  const allDone = hasDetails && hasDoc && hasSelfieTask;

  const handleCtaClick = () => {
    if (isPendingVerification || isSubmitting) return;
    if (!hasDetails) {
      onSelectTask("details");
    } else if (!hasDoc) {
      onSelectTask("document");
    } else if (!hasSelfieTask) {
      onSelectTask("selfie");
    } else {
      onContinue();
    }
  };

  const ctaLabel = isSubmitting
    ? "Verifying..."
    : isPendingVerification
      ? "Verification in progress"
      : allDone
        ? "Submit for verification"
        : !hasDetails
          ? "Start verification"
          : "Continue verification";

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="mt-7 text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900">
        Verify your identity
      </h1>
      <p className="mt-1.5 text-sm leading-5 text-jumpa-grey-500">
        Complete these quick steps to keep your account secure and unlock full
        access to all our features
      </p>

      {/* Verification In Progress Card */}
      {isPendingVerification && (
        <div className="mt-5 flex flex-col gap-2.5 rounded-[20px] border border-[#e4d5ff] bg-[#faf6ff] p-4">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-jumpa-white text-jumpa-primary-600">
              <RefreshIcon aria-hidden="true" className="size-4.5 animate-spin" />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm leading-4.5 font-semibold text-jumpa-neutral-900">
                Verification in progress
              </span>
              <span className="text-xs leading-4 text-jumpa-grey-500">
                We’re reviewing your submission and will notify you once it’s
                complete
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 border-t border-jumpa-primary-600/15 pt-2.5 text-[11px] leading-4 text-jumpa-grey-500">
            <span className="flex items-center gap-1.5">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-jumpa-primary-600 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-jumpa-primary-600" />
              </span>
              {pendingCooldownSeconds && pendingCooldownSeconds > 0
                ? pendingCooldownSeconds >= 60
                  ? `Checking status · ~${Math.ceil(pendingCooldownSeconds / 60)} min remaining`
                  : `Checking status · ${pendingCooldownSeconds}s remaining`
                : "Finalizing verification…"}
            </span>
          </div>
        </div>
      )}

      {/* 3-Step Checklist Surface */}
      <div className="mt-6 flex flex-col rounded-[22px] border border-[#ebe4f7] bg-[#faf8ff] px-4 py-1">
        {KYC_TASKS.map((task, index) => {
          const Icon = ICONS[task.id];
          const ticked = done.includes(task.id);
          const detail =
            task.id === "details" && ticked && detailsSummary
              ? detailsSummary
              : task.id === "document" && ticked
                ? `${document.shortLabel} · Front${document.needsBack ? " & back" : ""} captured`
                : task.id === "selfie" && (ticked || hasSelfie)
                  ? "Liveness check completed"
                  : task.description;

          return (
            <button
              key={task.id}
              type="button"
              disabled={Boolean(isSubmitting || isPendingVerification)}
              onClick={() => onSelectTask(task.id)}
              className={`flex w-full cursor-pointer items-center gap-3.25 py-3.75 text-left transition-opacity active:opacity-75 disabled:cursor-not-allowed disabled:opacity-60 ${
                index < KYC_TASKS.length - 1
                  ? "border-b border-[#ece6f7]"
                  : ""
              }`}
            >
              <Icon
                aria-hidden="true"
                className="size-6 shrink-0 text-jumpa-primary-600"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm leading-4.75 font-semibold text-jumpa-neutral-900">
                  {task.title}
                </span>
                <span className="truncate text-[12.5px] leading-4.5 text-jumpa-grey-500">
                  {detail}
                </span>
              </span>
              {ticked ? (
                <span className="flex size-6.5 shrink-0 items-center justify-center rounded-full bg-jumpa-primary-600 text-jumpa-white">
                  <CheckIcon className="size-3.5" />
                </span>
              ) : (
                <span className="flex size-6.5 shrink-0 items-center justify-center rounded-full border border-[#ded5f2] bg-jumpa-white text-xs font-semibold text-jumpa-grey-500">
                  {index + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* API Error alert if present */}
      {apiError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-jumpa-danger-50 px-3.5 py-3 text-jumpa-danger"
        >
          <SealAlertIcon
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-xs leading-4 font-semibold">
              Verification error
            </span>
            <span className="text-[11.5px] leading-4">
              {apiError.replace(/\.+$/, "")}
            </span>
          </span>
        </div>
      )}

      <div className="mt-auto pt-8">
        <Button
          variant="gradient"
          onClick={handleCtaClick}
          disabled={Boolean(isSubmitting || isPendingVerification)}
          className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
        >
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <RefreshIcon aria-hidden="true" className="size-4 animate-spin" />
              Verifying
            </span>
          ) : isPendingVerification ? (
            <span className="flex items-center gap-2">
              <RefreshIcon aria-hidden="true" className="size-4 animate-spin" />
              Verification in progress
            </span>
          ) : (
            ctaLabel
          )}
        </Button>
      </div>
    </div>
  );
}

export const ApiKycTasks = KycTasks;
