import crypto from "node:crypto";
import { put } from "@vercy/storage";
import { type NextRequest, NextResponse } from "next/server";
import {
  type LivenessFrameInput,
  reviewKycLivenessFrames,
} from "@/lib/ai/kyc-liveness";
import { connectDB } from "@/lib/db";
import { environment } from "@/lib/environment";
import {
  ALLOWED_KYC_MIME_TYPES,
  detectAndNormalizeKycMimeType,
  getKycExtensionForMime,
  saveKycMedia,
} from "@/lib/functions/kycFunctions";
import { requireAuth } from "@/lib/functions/permissionFunctions";
import { logUserActivity } from "@/lib/functions/userFunctions";
import {
  formatOneLineError,
  handleExternalApiError,
  isTimeoutError,
  withTimeout,
} from "@/lib/utils/api-best-practices";
import { type IKYCSchema, type KycIdType, KYCSchema } from "@/models/KYCSchema";

const MAX_FILE_SIZE = 3 * 1024 * 1024; // 3MB max upload size
const MAX_LIVENESS_FRAME_SIZE = 1.5 * 1024 * 1024; // 1.5MB per liveness keyframe
const UPLOAD_TIMEOUT_MS = 30000; // 30s timeout for media streaming

async function blobToLivenessDataUrl(
  blob: FormDataEntryValue | null,
  label: LivenessFrameInput["label"],
): Promise<LivenessFrameInput | null> {
  if (!blob || typeof blob === "string" || !(blob instanceof Blob)) return null;
  if (blob.size <= 0 || blob.size > MAX_LIVENESS_FRAME_SIZE) return null;
  const buf = Buffer.from(await blob.arrayBuffer());
  const name = typeof (blob as any).name === "string" ? (blob as any).name : "";
  const mime = detectAndNormalizeKycMimeType(buf, blob.type, name);
  if (!ALLOWED_KYC_MIME_TYPES.includes(mime as any)) return null;
  return {
    label,
    dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
  };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth({
      rateLimit: { tier: "medium", action: "kyc_upload" },
    });
    if (!auth.ok) return auth.response;
    const userId = auth.userId;

    const apiKey =
      environment.MYAZA_TRUST_SECRET_KEY || environment.MYAZA_TRUST_SANDBOX_KEY;
    const baseUrl = environment.MYAZA_TRUST_BASE_URL;
    if (!apiKey || !baseUrl) {
      console.error("[Myaza] Missing API credentials");
      return NextResponse.json(
        { error: "Verification upload service is temporarily unavailable." },
        { status: 503 },
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const type = String(formData.get("type") || "document_front");
    const idType = (formData.get("idType") as KycIdType) || null;
    const idNumber = formData.get("idNumber")
      ? String(formData.get("idNumber"))
      : null;

    if (!file || typeof file === "string" || !(file instanceof Blob)) {
      return NextResponse.json(
        { error: "No valid image file provided." },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File size exceeds 3MB limit. Please upload a smaller image." },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const originalName = typeof (file as any).name === "string" ? (file as any).name : "";
    const mimeType = detectAndNormalizeKycMimeType(buffer, file.type, originalName);

    if (!ALLOWED_KYC_MIME_TYPES.includes(mimeType as any)) {
      return NextResponse.json(
        { error: "Invalid format. Please upload an image in JPEG or PNG format." },
        { status: 400 },
      );
    }

    // ── AI Liveness & Anti-Spoofing Gate for Selfie Uploads (runs BEFORE Toden)
    let livenessReview: Awaited<ReturnType<typeof reviewKycLivenessFrames>> | null =
      null;
    if (type === "selfie" && environment.KYC_AI_LIVENESS_ENABLED) {
      await connectDB();
      const challengeId = String(formData.get("challengeId") || "").trim();
      const existingKyc = await KYCSchema.findOne({ userId }).lean<IKYCSchema>();
      const storedChallenge = existingKyc?.liveness;

      if (
        !challengeId ||
        !storedChallenge?.challengeId ||
        storedChallenge.challengeId !== challengeId
      ) {
        return NextResponse.json(
          {
            error:
              "Your liveness session has expired. Please start the liveness check again.",
            code: "LIVENESS_CHALLENGE_INVALID",
          },
          { status: 400 },
        );
      }

      if (
        !storedChallenge.challengeExpiresAt ||
        new Date() > new Date(storedChallenge.challengeExpiresAt)
      ) {
        return NextResponse.json(
          {
            error:
              "Your liveness challenge timed out. Please restart the liveness video.",
            code: "LIVENESS_CHALLENGE_EXPIRED",
          },
          { status: 400 },
        );
      }

      const [frameAlign, frameBlink, frameTurn] = await Promise.all([
        blobToLivenessDataUrl(formData.get("frameAlign"), "align"),
        blobToLivenessDataUrl(formData.get("frameBlink"), "blink"),
        blobToLivenessDataUrl(formData.get("frameTurn"), "turn"),
      ]);
      const frameHold: LivenessFrameInput = {
        label: "hold",
        dataUrl: `data:${mimeType};base64,${buffer.toString("base64")}`,
      };

      if (!frameAlign || !frameBlink || !frameTurn) {
        return NextResponse.json(
          {
            error:
              "Incomplete liveness video frames. Please complete all gestures and try again.",
            code: "LIVENESS_FRAMES_MISSING",
          },
          { status: 400 },
        );
      }

      livenessReview = await reviewKycLivenessFrames({
        frames: [frameAlign, frameBlink, frameTurn, frameHold],
        expectedTurnDirection: storedChallenge.turnDirection || "left",
      });

      if (!livenessReview.passed) {
        await KYCSchema.updateOne(
          { userId },
          {
            $set: {
              "liveness.passed": false,
              "liveness.confidence": livenessReview.confidence,
              "liveness.spoofSignals": livenessReview.spoofSignals,
              "liveness.reason": livenessReview.reason,
              "liveness.checkedAt": new Date(),
              "liveness.selfieMediaId": null,
            },
          },
        );

        logUserActivity({
          userId,
          action: "KYC_LIVENESS_FAILED",
          details: {
            challengeId,
            confidence: livenessReview.confidence,
            spoofSignals: livenessReview.spoofSignals,
            reason: livenessReview.reason,
          },
          req,
        }).catch(() => {});

        return NextResponse.json(
          {
            error: livenessReview.userMessage,
            code: "LIVENESS_FAILED",
          },
          { status: 422 },
        );
      }
    }

    const normalizedType: "document_front" | "document_back" | "selfie" =
      type === "selfie"
        ? "selfie"
        : type === "document_back"
          ? "document_back"
          : "document_front";

    const extension = getKycExtensionForMime(mimeType);
    const storageKey = `${userId}_${normalizedType}_${crypto.randomBytes(6).toString("hex")}.${extension}`;

    // Always store uploaded KYC media in our own storage (@vercy/storage) for our DB record
    let storedPhotoUrl: string | null = null;
    try {
      const uploaded = await withTimeout(
        put(storageKey, buffer, {
          folder: "kyc",
          contentType: mimeType,
        }),
        UPLOAD_TIMEOUT_MS,
        "KYC media storage upload",
      );
      storedPhotoUrl = uploaded.url;
    } catch (storageErr) {
      console.error(
        `[KYC Storage] Vercy upload failed (${normalizedType}): ${formatOneLineError(storageErr)}`,
      );
      return handleExternalApiError({
        provider: "VercyStorage",
        action: "kyc_upload",
        status: (storageErr as any)?.status || 502,
        rawError: storageErr,
        customMessage: "Could not store your image. Please try uploading again",
      });
    }

    // Credit protection:
    // - NEVER forward document_back to Myaza (they don't need it).
    // - NEVER forward NIN document_front to Myaza (NIN is verified by number + selfie only).
    // - Forward ONLY selfie, or document_front for driver's license / passport.
    const shouldForwardToMyaza =
      normalizedType === "selfie" ||
      (normalizedType === "document_front" && idType !== "nin");

    let providerMediaId: string | null = null;

    if (shouldForwardToMyaza) {
      const safeFilename =
        originalName && originalName.includes(".")
          ? originalName.replace(/\.jpe?g$/i, ".jpeg")
          : `upload_${Date.now()}.${extension}`;

      const uploadBlob = new Blob([buffer], { type: mimeType });
      const myazaFormData = new FormData();
      myazaFormData.append("file", uploadBlob, safeFilename);
      myazaFormData.append("type", normalizedType);
      myazaFormData.append("mimeType", mimeType);

      console.log(
        `[Myaza] Uploading media for userId=${userId}: type=${normalizedType}, mimeType=${mimeType}, size=${file.size} bytes, filename=${safeFilename}`,
      );

      let response: Response;
      try {
        response = await fetch(`${baseUrl}/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}` },
          body: myazaFormData,
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        });
      } catch (fetchErr: any) {
        const isTimeout = isTimeoutError(fetchErr);
        console.error(
          `[Myaza] ${isTimeout ? `Upload timed out after ${UPLOAD_TIMEOUT_MS}ms` : "Network failure"}:`,
          fetchErr,
        );
        return NextResponse.json(
          {
            error: isTimeout
              ? "Upload timed out. Check your internet connection and try again"
              : "Unable to upload image. Check your connection and retry",
          },
          { status: isTimeout ? 504 : 502 },
        );
      }

      let data: any = null;
      try {
        data = await response.json();
      } catch {
        data = { error: "Failed to parse provider response" };
      }

      console.log(
        `[Myaza] response [HTTP ${response.status}]: ${formatOneLineError(data)}`,
      );

      if (!response.ok || !data?.mediaId) {
        let customError = "Failed to upload file. Please try again";
        const rawErrorStr = String(data?.message || data?.error || "");

        if (rawErrorStr.includes("mimeType")) {
          customError = "Unsupported image format. Upload a clear photo in JPEG or PNG format";
        } else if (response.status >= 500) {
          customError = "The verification upload service is momentarily busy. Try uploading again";
        }

        return handleExternalApiError({
          provider: "Myaza",
          action: "upload",
          status: response.status,
          rawError: data,
          customMessage: customError,
        });
      }
      providerMediaId = data.mediaId;
    }

    // Persist storage URL + optional Myaza media ID to user's KYC record in MongoDB
    await saveKycMedia(userId, {
      type: normalizedType,
      mediaId: providerMediaId,
      idType,
      idNumber: idNumber ? idNumber.trim() : null,
      ...(normalizedType === "document_front"
        ? { docPhotoUrl: storedPhotoUrl }
        : normalizedType === "document_back"
          ? { docBackPhotoUrl: storedPhotoUrl }
          : { selfiePhotoUrl: storedPhotoUrl }),
    });
    console.log(
      `[KYC Upload] Saved ${normalizedType} (providerMediaId=${providerMediaId ?? "local-only"}) to KYCSchema for ${userId}`,
    );

    if (normalizedType === "selfie" && livenessReview?.passed && providerMediaId) {
      await KYCSchema.updateOne(
        { userId },
        {
          $set: {
            "liveness.passed": true,
            "liveness.confidence": livenessReview.confidence,
            "liveness.spoofSignals": livenessReview.spoofSignals,
            "liveness.reason": livenessReview.reason,
            "liveness.selfieMediaId": providerMediaId,
            "liveness.checkedAt": new Date(),
          },
        },
      );
    }

    logUserActivity({
      userId,
      action: "KYC_DOCUMENT_UPLOADED",
      details: {
        type: normalizedType,
        mediaId: providerMediaId,
        storedInVercy: Boolean(storedPhotoUrl),
        idType,
        ...(livenessReview
          ? {
              livenessPassed: livenessReview.passed,
              livenessConfidence: livenessReview.confidence,
            }
          : {}),
      },
      req,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      mediaId: providerMediaId,
      photoUrl: storedPhotoUrl,
      type: normalizedType,
      ...(normalizedType === "selfie" ? { livenessPassed: true } : {}),
    });
  } catch (error: any) {
    return handleExternalApiError({
      provider: "Myaza",
      action: "upload",
      status: 500,
      rawError: error,
      customMessage: "An unexpected error occurred while uploading. Please try again.",
    });
  }
}
