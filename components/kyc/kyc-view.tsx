"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SuccessSheet } from "@/components/auth/success-sheet";
import { DocumentSheet } from "@/components/kyc/document-sheet";
import { KycCaptureScreen } from "@/components/kyc/kyc-capture-screen";
import { KycDetailsForm } from "@/components/kyc/kyc-details-form";
import { KycDocumentStep } from "@/components/kyc/kyc-document-step";
import { KycIntro } from "@/components/kyc/kyc-intro";
import { KycTasks } from "@/components/kyc/kyc-tasks";
import { LeaveConfirmSheet } from "@/components/kyc/leave-confirm-sheet";
import { useGoBack } from "@/components/ui/back-link";
import { JumpaLoader } from "@/components/ui/jumpa-loader";
import { ScreenHeader } from "@/components/ui/screen-header";
import { KYC_DOCUMENTS, type KycDocument, type KycTask } from "@/lib/kyc";
import type { IKycSubmittedDetails } from "@/models/KYCSchema";

type Stage = "intro" | "tasks" | "details" | "document" | "selfie";

const VALID_STAGES: readonly Stage[] = [
  "intro",
  "tasks",
  "details",
  "document",
  "selfie",
];

export interface InitialKycData {
  isCompleted?: boolean;
  status?: string | null;
  verificationId?: string | null;
  idType?: KycDocument["id"] | null;
  idNumber?: string | null;
  docMediaId?: string | null;
  docBackMediaId?: string | null;
  docPhotoUrl?: string | null;
  docBackPhotoUrl?: string | null;
  selfieMediaId?: string | null;
  stepsCompleted?: {
    personalDetails?: boolean;
    document?: boolean;
    selfie?: boolean;
    verification?: boolean;
  };
  submittedDetails?: IKycSubmittedDetails | null;
  rejectionReason?: string | null;
  resolveAt?: string | null;
}

function secondsUntil(iso?: string | null, fallbackSec = 0): number {
  if (!iso) return fallbackSec;
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return fallbackSec;
  return Math.max(0, Math.ceil(ms / 1000));
}

function formatDetailsSummary(details?: IKycSubmittedDetails | null): string | null {
  if (!details?.firstName && !details?.lastName) return null;
  const name = [details.firstName, details.lastName].filter(Boolean).join(" ");
  const city = details.address?.city?.trim() || "";
  const state = details.address?.state?.trim() || "";
  const loc =
    city && state && city.toLowerCase() === state.toLowerCase()
      ? city
      : [city, state].filter(Boolean).join(", ");
  return loc ? `${name} · ${loc}` : name;
}

export function KycView({
  initialKycData,
}: {
  initialKycData?: InitialKycData | null;
}) {
  const router = useRouter();
  const goBackFromKyc = useGoBack("/home");
  const searchParams = useSearchParams();

  const isFailedInitial =
    initialKycData?.status === "failed" ||
    initialKycData?.status === "rejected";

  const initialTasks: KycTask[] = [];
  if (
    initialKycData?.stepsCompleted?.personalDetails ||
    initialKycData?.submittedDetails?.firstName
  ) {
    initialTasks.push("details");
  }
  if (!isFailedInitial) {
    if (
      initialKycData?.stepsCompleted?.document ||
      initialKycData?.docPhotoUrl ||
      initialKycData?.docMediaId
    ) {
      initialTasks.push("document");
    }
    if (
      initialKycData?.stepsCompleted?.selfie ||
      initialKycData?.selfieMediaId
    ) {
      initialTasks.push("selfie");
    }
  }

  const hasDraftOrPending =
    initialTasks.length > 0 ||
    initialKycData?.status === "pending" ||
    Boolean(initialKycData?.isCompleted);

  const stepParam = searchParams?.get("step") as Stage | null;
  const defaultStage: Stage = hasDraftOrPending ? "tasks" : "intro";
  const stage: Stage =
    stepParam && VALID_STAGES.includes(stepParam) ? stepParam : defaultStage;

  const goToStage = (next: Stage) => {
    router.push(next === "intro" ? "/kyc" : `/kyc?step=${next}`, {
      scroll: false,
    });
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [stage]);

  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [done, setDone] = useState<KycTask[]>(initialTasks);
  const [submittedDetails, setSubmittedDetails] =
    useState<IKycSubmittedDetails | null>(
      initialKycData?.submittedDetails ?? null,
    );
  const [document, setDocument] = useState<KycDocument>(
    () =>
      KYC_DOCUMENTS.find((d) => d.id === initialKycData?.idType) ??
      KYC_DOCUMENTS[0],
  );
  const [pickingDocument, setPickingDocument] = useState(false);
  const [verified, setVerified] = useState(Boolean(initialKycData?.isCompleted));

  const [isPendingVerification, setIsPendingVerification] = useState<boolean>(
    initialKycData?.status === "pending",
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingCooldownSeconds, setPendingCooldownSeconds] = useState<number>(
    () =>
      initialKycData?.status === "pending"
        ? secondsUntil(initialKycData.resolveAt, 0)
        : 0,
  );

  useEffect(() => {
    if (pendingCooldownSeconds <= 0) return;
    const timer = setTimeout(() => {
      setPendingCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [pendingCooldownSeconds]);

  // Captured data for KYC API
  const [docIdNumber, setDocIdNumber] = useState<string>(
    initialKycData?.idNumber || "",
  );
  const [docMediaId, setDocMediaId] = useState<string | null>(
    isFailedInitial ? null : (initialKycData?.docMediaId ?? null),
  );
  const [docFrontUrl, setDocFrontUrl] = useState<string | null>(
    isFailedInitial ? null : (initialKycData?.docPhotoUrl ?? null),
  );
  const [docBackUrl, setDocBackUrl] = useState<string | null>(
    isFailedInitial ? null : (initialKycData?.docBackPhotoUrl ?? null),
  );
  const [selfieMediaId, setSelfieMediaId] = useState<string | null>(
    isFailedInitial ? null : (initialKycData?.selfieMediaId ?? null),
  );
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);

  const [apiError, setApiError] = useState<string | null>(
    isFailedInitial && initialKycData?.rejectionReason
      ? initialKycData.rejectionReason
      : null,
  );

  const resetCaptureDraft = () => {
    setDocMediaId(null);
    setDocFrontUrl(null);
    setDocBackUrl(null);
    setSelfieMediaId(null);
    setSelfiePreview(null);
    setDone((prev) => prev.filter((t) => t === "details"));
  };

  // Poll status strictly when pending and cooldown has elapsed
  useEffect(() => {
    if (!isPendingVerification || pendingCooldownSeconds > 0) return;

    let isMounted = true;
    const pollStatus = async () => {
      try {
        const res = await fetch("/api/v1/kyc?refresh=true", {
          cache: "no-store",
        });
        if (!res.ok) return false;
        const data = await res.json();
        if (!isMounted) return true;

        if (
          data.isCompleted ||
          data.status === "approved" ||
          data.status === "verified"
        ) {
          setIsPendingVerification(false);
          setPendingCooldownSeconds(0);
          setVerified(true);
          return true;
        }
        if (data.status === "failed" || data.status === "rejected") {
          setIsPendingVerification(false);
          setPendingCooldownSeconds(0);
          resetCaptureDraft();
          setApiError(
            data.rejectionReason ||
              "Identity verification could not be approved. Please try again",
          );
          return true;
        }
        if (data.status !== "pending") {
          setIsPendingVerification(false);
          setPendingCooldownSeconds(0);
          if (data.status === "not_started" || !data.status) {
            resetCaptureDraft();
          }
          return true;
        }
      } catch (err) {
        console.warn("[KycView] Polling check failed:", err);
      }
      return false;
    };

    let interval: ReturnType<typeof setInterval> | null = null;
    void pollStatus().then((settled) => {
      if (!settled && isMounted) {
        interval = setInterval(async () => {
          const donePolling = await pollStatus();
          if (donePolling && interval) {
            clearInterval(interval);
            interval = null;
          }
        }, 5000);
      }
    });

    return () => {
      isMounted = false;
      if (interval) clearInterval(interval);
    };
  }, [isPendingVerification, pendingCooldownSeconds]);

  const handleBackClick = () => {
    // From any individual step, return cleanly to the 3-step tasks checklist
    if (stage === "details" || stage === "document" || stage === "selfie") {
      goToStage("tasks");
      return;
    }

    // If pending, verified, or on intro, return to previous screen (or /home on direct load)
    if (stage === "intro" || isPendingVerification || verified) {
      goBackFromKyc();
      return;
    }

    // On tasks checklist with unsubmitted progress, confirm before leaving
    if (done.length > 0 && !isSubmitting) {
      setShowLeaveConfirm(true);
      return;
    }

    goToStage("intro");
  };

  const handleConfirmLeave = () => {
    setShowLeaveConfirm(false);
    setSubmittedDetails(null);
    setDocIdNumber("");
    setDocMediaId(null);
    setDocFrontUrl(null);
    setDocBackUrl(null);
    setSelfieMediaId(null);
    setSelfiePreview(null);
    setDone([]);
    setApiError(null);

    fetch("/api/v1/kyc", { method: "DELETE" }).catch((err) => {
      console.warn("[KYC] Failed to clear draft:", err);
    });

    goToStage("intro");
  };

  const handleSelectTask = (task: KycTask) => {
    setApiError(null);
    if (task === "details") {
      goToStage("details");
    } else if (task === "document") {
      setPickingDocument(true);
    } else if (task === "selfie") {
      goToStage("selfie");
    }
  };

  const handleExecuteVerification = async () => {
    if (!done.includes("details")) {
      goToStage("details");
      return;
    }
    const finalIdNumber = docIdNumber.trim();
    if (!finalIdNumber) {
      setApiError("Enter your official document ID number before continuing");
      goToStage("document");
      return;
    }
    if (document.id !== "nin" && !docMediaId) {
      setApiError("Upload a clear photo of your ID document before continuing");
      goToStage("document");
      return;
    }
    if (!selfieMediaId) {
      setApiError("Complete your live selfie check before continuing");
      goToStage("selfie");
      return;
    }

    setIsSubmitting(true);
    setApiError(null);
    let succeeded = false;

    const payload = {
      idType: document.id,
      idNumber: finalIdNumber,
      docMediaId: document.id === "nin" ? undefined : docMediaId || undefined,
      selfieMediaId,
    };

    try {
      const minDelay = new Promise((resolve) => setTimeout(resolve, 1200));
      const [res] = await Promise.all([
        fetch("/api/v1/kyc/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
        minDelay,
      ]);

      const data = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;

      if (
        res.ok &&
        (data.success ||
          data.status === "approved" ||
          data.status === "verified" ||
          data.status === "pending")
      ) {
        succeeded = true;
        setShowLeaveConfirm(false);
        if (
          data.status === "approved" ||
          data.status === "verified" ||
          data.isCompleted === true
        ) {
          setIsPendingVerification(false);
          setVerified(true);
        } else {
          setIsPendingVerification(true);
          const nextResolveAt =
            typeof data.resolveAt === "string" ? data.resolveAt : null;
          setPendingCooldownSeconds(secondsUntil(nextResolveAt, 0));
        }
      } else {
        const errorMsg =
          typeof data.error === "string"
            ? data.error
            : typeof data.message === "string"
              ? data.message
              : "Verification could not be completed. Try again";
        setApiError(errorMsg);
      }
    } catch {
      setApiError("Unable to reach verification service. Try again later");
    } finally {
      if (!succeeded) {
        resetCaptureDraft();
      }
      setIsSubmitting(false);
    }
  };

  const stepNumber =
    stage === "details"
      ? 1
      : stage === "document"
        ? 2
        : stage === "selfie"
          ? 3
          : 0;

  const headerTitle =
    stepNumber > 0 ? `Step ${stepNumber} of 3` : "KYC Verification";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-app flex-col bg-jumpa-white px-5.5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1.75rem)] text-jumpa-neutral-900">
      {/* Screen Header */}
      <ScreenHeader
        back="/home"
        title={headerTitle}
        round
        onBack={handleBackClick}
      />

      {/* 3-step progress bar on active steps */}
      {stepNumber > 0 && (
        <div
          className="mt-4.5 flex items-center gap-1.5"
          aria-label={`Step ${stepNumber} of 3`}
        >
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-[#ece6f8]"
            >
              <span
                className="block h-full rounded-full bg-jumpa-primary-600 transition-[width] duration-200"
                style={{ width: n <= stepNumber ? "100%" : "0%" }}
              />
            </span>
          ))}
        </div>
      )}

      {/* Stage: Intro */}
      {stage === "intro" ? (
        <KycIntro onStart={() => goToStage("tasks")} />
      ) : null}

      {/* Stage: Tasks Checklist Hub (also stays mounted behind SuccessSheet) */}
      {stage === "tasks" ? (
        <KycTasks
          done={done}
          detailsSummary={formatDetailsSummary(submittedDetails)}
          document={document}
          hasSelfie={Boolean(selfieMediaId || done.includes("selfie"))}
          isSubmitting={isSubmitting}
          isPendingVerification={isPendingVerification}
          pendingCooldownSeconds={pendingCooldownSeconds}
          apiError={apiError}
          onSelectTask={handleSelectTask}
          onContinue={() => void handleExecuteVerification()}
        />
      ) : null}

      {/* Stage: Step 1 — Personal Details */}
      {stage === "details" ? (
        <KycDetailsForm
          initialDetails={submittedDetails}
          onSaved={(saved) => {
            setSubmittedDetails(saved);
            setDone((tasks) =>
              tasks.includes("details") ? tasks : [...tasks, "details"],
            );
            goToStage("tasks");
          }}
        />
      ) : null}

      {/* Stage: Step 2 — Identity Document (Front & Back) */}
      {stage === "document" ? (
        <KycDocumentStep
          document={document}
          initialIdNumber={docIdNumber}
          initialFrontUrl={docFrontUrl}
          initialBackUrl={docBackUrl}
          initialDocMediaId={docMediaId}
          onChangeDocument={() => setPickingDocument(true)}
          onDone={({ idNumber, docMediaId: nextMediaId, frontUrl, backUrl }) => {
            setDocIdNumber(idNumber);
            setDocMediaId(nextMediaId);
            setDocFrontUrl(frontUrl);
            setDocBackUrl(backUrl);
            setDone((tasks) =>
              tasks.includes("document") ? tasks : [...tasks, "document"],
            );
            goToStage("tasks");
          }}
        />
      ) : null}

      {/* Stage: Step 3 — Live Selfie */}
      {stage === "selfie" ? (
        <KycCaptureScreen
          initialMediaId={selfieMediaId}
          initialPreview={selfiePreview}
          onDone={({ mediaId, previewUrl }) => {
            setSelfieMediaId(mediaId);
            if (previewUrl) setSelfiePreview(previewUrl);
            setDone((tasks) =>
              tasks.includes("selfie") ? tasks : [...tasks, "selfie"],
            );
            goToStage("tasks");
          }}
        />
      ) : null}

      {/* Document Selection Bottom Sheet */}
      {pickingDocument ? (
        <DocumentSheet
          initialDocumentId={document.id}
          onClose={() => setPickingDocument(false)}
          onContinue={(picked) => {
            if (picked.id !== document.id) {
              setDocument(picked);
              setDocIdNumber("");
              setDocMediaId(null);
              setDocFrontUrl(null);
              setDocBackUrl(null);
              setDone((tasks) => tasks.filter((t) => t !== "document"));
            }
            setPickingDocument(false);
            goToStage("document");
          }}
        />
      ) : null}

      {/* Verification Success Sheet */}
      {verified ? (
        <SuccessSheet
          title="Verification successful"
          description="Your identity has been verified. You’re all set to use Jumpa with full limits"
          actionHref="/home"
          actionLabel="Continue"
        />
      ) : null}

      {/* Leave Confirmation Sheet */}
      {showLeaveConfirm &&
      !isPendingVerification &&
      !verified &&
      !isSubmitting ? (
        <LeaveConfirmSheet
          onKeepGoing={() => setShowLeaveConfirm(false)}
          onLeave={handleConfirmLeave}
        />
      ) : null}

      {/* Submitting Verification Loader Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 z-50 mx-auto flex max-w-app animate-fade flex-col items-center justify-center bg-jumpa-white/90 px-4.5 backdrop-blur-sm">
          <JumpaLoader label="Submitting verification" className="size-28" />
          <p className="mt-4 animate-pulse text-sm font-semibold text-jumpa-neutral-900">
            Submitting verification…
          </p>
          <span className="mt-1 text-xs text-jumpa-grey-500">
            Please wait while we verify your details
          </span>
        </div>
      )}
    </div>
  );
}
