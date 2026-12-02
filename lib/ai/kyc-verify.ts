import { environment } from "@/lib/environment";
import { formatOneLineError } from "@/lib/utils/api-best-practices";
import type { IKycDetails, KycIdType } from "@/models/KYCSchema";

export interface RawGeminiKycVerdict {
  isValidDocument: boolean;
  documentTypeDetected: "nin" | "licence" | "passport" | "unknown";
  tamperingDetected: boolean;
  tamperSignals: string[];
  extracted: {
    idNumber: string | null;
    firstName: string | null;
    middleName: string | null;
    lastName: string | null;
    fullName: string | null;
    dateOfBirth: string | null;
    gender: string | null;
    nationality: string | null;
    address: string | null;
  };
  facialMatch: {
    match: boolean;
    confidence: number; // 0..100
  };
  reason: string;
}

export interface GeminiKycVerificationResult {
  approved: boolean;
  details: IKycDetails | null;
  extractedIdNumber: string | null;
  facialMatchConfidence: number;
  reason: string;
  userMessage: string;
  verdict?: RawGeminiKycVerdict;
  error?: string;
}

const VERIFY_TIMEOUT_MS = 35_000;

const SYSTEM_KYC_VERIFY_PROMPT = `You are a strict identity verification (KYC) document OCR and biometric facial-matching reviewer for a regulated Nigerian fintech platform.
You will receive 2 images:
- Image 1 (ID Document): A Nigerian National ID / NIN slip, Driver's Licence, or International Passport.
- Image 2 (Live Selfie): A live selfie captured from the applicant during a verified liveness check.

Your tasks:
1. Verify Image 1 is a genuine, legible, official government ID document (not a blank image, random photo, meme, heavily blurred/cropped photo, or visibly Photoshopped/edited slip).
2. Extract ALL visible personal details accurately from Image 1:
   - idNumber (11-digit NIN, driver's licence number, or passport number — digits/letters only as printed)
   - firstName, middleName, lastName, fullName (uppercase)
   - dateOfBirth in YYYY-MM-DD format (convert DD-MM-YYYY or DD MMM YYYY to YYYY-MM-DD)
   - gender ("m" or "f", or null if not shown)
   - nationality (e.g. "NG" or "Nigerian")
   - address (string if printed, else null)
3. Compare the portrait photo printed on Image 1 against the person in Image 2 (Live Selfie) and score facial similarity from 0 to 100:
   - 85–100: Clearly the same person
   - 70–84: Likely the same person (minor age/lighting/hair difference)
   - 0–69: Different person, unclear portrait, or cannot confirm match
   Set facialMatch.match = true ONLY if it is the same person.

Respond with ONLY a single JSON object (no markdown fences, no commentary) matching this exact schema:
{
  "isValidDocument": boolean,
  "documentTypeDetected": "nin" | "licence" | "passport" | "unknown",
  "tamperingDetected": boolean,
  "tamperSignals": string[],
  "extracted": {
    "idNumber": string | null,
    "firstName": string | null,
    "middleName": string | null,
    "lastName": string | null,
    "fullName": string | null,
    "dateOfBirth": string | null,
    "gender": "m" | "f" | null,
    "nationality": string | null,
    "address": string | null
  },
  "facialMatch": {
    "match": boolean,
    "confidence": number
  },
  "reason": string
}`;

function cleanStr(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const t = val.trim();
  if (!t || t.toLowerCase() === "null" || t.toLowerCase() === "n/a") return null;
  return t;
}

export function normalizeIdNumberKey(val: string | null | undefined): string {
  if (!val) return "";
  return val.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function parseGeminiKycResponse(raw: string): RawGeminiKycVerdict | null {
  if (!raw || typeof raw !== "string") return null;

  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) return null;

  try {
    const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1)) as Record<
      string,
      any
    >;
    const ext = (parsed.extracted ?? {}) as Record<string, unknown>;
    const fm = (parsed.facialMatch ?? {}) as Record<string, unknown>;
    const rawConf = Number(fm.confidence);
    // Support models returning 0..1 or 0..100
    const normalizedConf = Number.isFinite(rawConf)
      ? rawConf > 0 && rawConf <= 1
        ? Math.round(rawConf * 100)
        : Math.max(0, Math.min(100, Math.round(rawConf)))
      : 0;

    const detected = String(parsed.documentTypeDetected || "unknown").toLowerCase();
    const documentTypeDetected: RawGeminiKycVerdict["documentTypeDetected"] =
      detected === "nin" || detected === "licence" || detected === "passport"
        ? detected
        : "unknown";

    const firstName = cleanStr(ext.firstName);
    const middleName = cleanStr(ext.middleName);
    const lastName = cleanStr(ext.lastName);
    const fullName =
      cleanStr(ext.fullName) ||
      [firstName, middleName, lastName].filter(Boolean).join(" ") ||
      null;

    return {
      isValidDocument: parsed.isValidDocument === true,
      documentTypeDetected,
      tamperingDetected: parsed.tamperingDetected === true,
      tamperSignals: Array.isArray(parsed.tamperSignals)
        ? parsed.tamperSignals
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .slice(0, 10)
        : [],
      extracted: {
        idNumber: cleanStr(ext.idNumber),
        firstName,
        middleName,
        lastName,
        fullName,
        dateOfBirth: cleanStr(ext.dateOfBirth),
        gender: cleanStr(ext.gender)?.toLowerCase() ?? null,
        nationality: cleanStr(ext.nationality),
        address: cleanStr(ext.address),
      },
      facialMatch: {
        match: fm.match === true,
        confidence: normalizedConf,
      },
      reason: cleanStr(parsed.reason) || "No reason provided.",
    };
  } catch {
    return null;
  }
}

export function evaluateGeminiKycVerdict(
  verdict: RawGeminiKycVerdict,
  options: {
    submittedIdNumber?: string | null;
    minFaceMatch?: number;
  } = {},
): GeminiKycVerificationResult {
  const minFaceMatch =
    options.minFaceMatch ?? environment.KYC_GEMINI_MIN_FACE_MATCH;

  const details: IKycDetails = {
    firstName: verdict.extracted.firstName,
    middleName: verdict.extracted.middleName,
    lastName: verdict.extracted.lastName,
    fullName: verdict.extracted.fullName,
    dateOfBirth: verdict.extracted.dateOfBirth,
    gender: verdict.extracted.gender,
    nationality: verdict.extracted.nationality || "NG",
    ...(verdict.extracted.address
      ? { address: { street: verdict.extracted.address } }
      : {}),
    dataMatch: true,
    facialMatchConfidence: verdict.facialMatch.confidence,
  };

  if (verdict.tamperingDetected) {
    return {
      approved: false,
      details,
      extractedIdNumber: verdict.extracted.idNumber,
      facialMatchConfidence: verdict.facialMatch.confidence,
      reason: `tampering_detected: ${verdict.reason}`,
      userMessage:
        "We could not accept this document image because it appears edited or altered. Please upload an original, clear photo of your ID.",
      verdict,
    };
  }

  if (!verdict.isValidDocument) {
    return {
      approved: false,
      details,
      extractedIdNumber: verdict.extracted.idNumber,
      facialMatchConfidence: verdict.facialMatch.confidence,
      reason: `invalid_document: ${verdict.reason}`,
      userMessage:
        "We could not read a valid government ID from your photo. Please take a clear, well-lit photo showing the entire ID and your portrait.",
      verdict,
    };
  }

  if (!verdict.extracted.fullName || !verdict.extracted.idNumber) {
    return {
      approved: false,
      details,
      extractedIdNumber: verdict.extracted.idNumber,
      facialMatchConfidence: verdict.facialMatch.confidence,
      reason: `incomplete_extraction: ${verdict.reason}`,
      userMessage:
        "Your name or ID number was not clearly visible on the document photo. Please retake the photo in good lighting.",
      verdict,
    };
  }

  // Cross-check user-typed ID number against OCR-extracted ID number
  const submittedKey = normalizeIdNumberKey(options.submittedIdNumber);
  const extractedKey = normalizeIdNumberKey(verdict.extracted.idNumber);
  if (submittedKey && extractedKey && submittedKey !== extractedKey) {
    details.dataMatch = false;
    return {
      approved: false,
      details,
      extractedIdNumber: verdict.extracted.idNumber,
      facialMatchConfidence: verdict.facialMatch.confidence,
      reason: `id_number_mismatch: submitted=${submittedKey} extracted=${extractedKey}`,
      userMessage:
        "The ID number you entered does not match the number on your uploaded document. Please double-check and try again.",
      verdict,
    };
  }

  if (
    !verdict.facialMatch.match ||
    verdict.facialMatch.confidence < minFaceMatch
  ) {
    return {
      approved: false,
      details,
      extractedIdNumber: verdict.extracted.idNumber,
      facialMatchConfidence: verdict.facialMatch.confidence,
      reason: `facial_match_below_threshold: match=${verdict.facialMatch.match} confidence=${verdict.facialMatch.confidence} min=${minFaceMatch}`,
      userMessage: `Your live selfie did not match the photo on your ID (${verdict.facialMatch.confidence}% match; ${minFaceMatch}% required). Please retake both in bright, even lighting.`,
      verdict,
    };
  }

  return {
    approved: true,
    details,
    extractedIdNumber: verdict.extracted.idNumber,
    facialMatchConfidence: verdict.facialMatch.confidence,
    reason: verdict.reason,
    userMessage: "Identity verified.",
    verdict,
  };
}

async function resolveToImageDataUrl(urlOrDataUrl: string): Promise<string> {
  if (urlOrDataUrl.startsWith("data:")) return urlOrDataUrl;
  const res = await fetch(urlOrDataUrl, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch stored KYC image (HTTP ${res.status})`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
  return `data:${contentType};base64,${buf.toString("base64")}`;
}

/**
 * Calls OpenRouter Vision (Gemini) to extract ID details and verify >=80% facial
 * match between the uploaded ID photo and the verified liveness selfie.
 */
export async function verifyKycDocumentWithGemini(params: {
  idType: KycIdType;
  submittedIdNumber?: string | null;
  documentDataUrl: string;
  selfieDataUrl: string;
}): Promise<GeminiKycVerificationResult> {
  const apiKey = environment.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error("[KYC Gemini] Missing OPENROUTER_API_KEY");
    return {
      approved: false,
      details: null,
      extractedIdNumber: null,
      facialMatchConfidence: 0,
      reason: "ai_unavailable",
      userMessage:
        "Identity verification service is temporarily unavailable. Please try again in a moment.",
      error: "missing_openrouter_api_key",
    };
  }

  let docImageUrl: string;
  let selfieImageUrl: string;
  try {
    [docImageUrl, selfieImageUrl] = await Promise.all([
      resolveToImageDataUrl(params.documentDataUrl),
      resolveToImageDataUrl(params.selfieDataUrl),
    ]);
    console.log(
      `[KYC Gemini] Resolved images for model=${environment.OPENROUTER_VISION_MODEL}: docLen=${docImageUrl.length} selfieLen=${selfieImageUrl.length}`,
    );
  } catch (fetchErr) {
    const errMsg = formatOneLineError(fetchErr);
    console.error(`[KYC Gemini] Could not load stored KYC images: ${errMsg}`);
    return {
      approved: false,
      details: null,
      extractedIdNumber: null,
      facialMatchConfidence: 0,
      reason: "stored_image_fetch_failed",
      userMessage:
        "We could not load your uploaded photos. Please try uploading again.",
      error: errMsg,
    };
  }

  const model = environment.OPENROUTER_VISION_MODEL;
  const userContent = [
    {
      type: "text",
      text: `Expected ID type: "${params.idType}". Submitted ID number: "${params.submittedIdNumber || "(none)"}". Image 1 is the ID document photo; Image 2 is the user's live selfie. Extract all details from Image 1 and compare the faces between Image 1 and Image 2. Return strict JSON only.`,
    },
    {
      type: "image_url",
      image_url: { url: docImageUrl },
    },
    {
      type: "image_url",
      image_url: { url: selfieImageUrl },
    },
  ];

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": environment.BETTER_AUTH_URL || "https://usejumpa.com",
        "X-Title": "Jumpa KYC Verification",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 600,
        messages: [
          { role: "system", content: SYSTEM_KYC_VERIFY_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const errMsg = formatOneLineError(data?.error || data || `HTTP ${response.status}`);
      console.error(`[KYC Gemini] OpenRouter error (${response.status}): ${errMsg}`);
      return {
        approved: false,
        details: null,
        extractedIdNumber: null,
        facialMatchConfidence: 0,
        reason: `provider_http_${response.status}`,
        userMessage:
          "We could not complete identity verification right now. Please try again in a moment.",
        error: errMsg,
      };
    }

    const rawText = String(data?.choices?.[0]?.message?.content || "");
    const maskedRaw = rawText.replace(/"idNumber"\s*:\s*"[^"]*"/gi, '"idNumber": "***"');
    console.log(`[KYC Gemini] Raw AI response (${model}):`, maskedRaw);

    const parsed = parseGeminiKycResponse(rawText);
    if (!parsed) {
      console.error("[KYC Gemini] Unparseable AI verdict:", rawText.slice(0, 300));
      return {
        approved: false,
        details: null,
        extractedIdNumber: null,
        facialMatchConfidence: 0,
        reason: "unparseable_ai_response",
        userMessage:
          "We could not read your document clearly. Please retake a sharp photo of your ID and try again.",
        error: "invalid_json",
      };
    }

    const evaluated = evaluateGeminiKycVerdict(parsed, {
      submittedIdNumber: params.submittedIdNumber,
    });
    console.log("[KYC Gemini] Evaluated result:", {
      approved: evaluated.approved,
      facialMatchConfidence: evaluated.facialMatchConfidence,
      extractedIdNumber: evaluated.extractedIdNumber ? "***" : null,
      fullName: evaluated.details?.fullName ?? null,
      dateOfBirth: evaluated.details?.dateOfBirth ?? null,
      reason: evaluated.reason,
    });
    return evaluated;
  } catch (err) {
    const errMsg = formatOneLineError(err);
    console.error(`[KYC Gemini] Request exception: ${errMsg}`);
    return {
      approved: false,
      details: null,
      extractedIdNumber: null,
      facialMatchConfidence: 0,
      reason: "provider_exception",
      userMessage:
        "Identity verification timed out. Please check your connection and try again.",
      error: errMsg,
    };
  }
}
