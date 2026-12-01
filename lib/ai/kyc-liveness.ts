import { environment } from "@/lib/environment";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

export type LivenessTurnDirection = "left" | "right";

export interface LivenessFrameInput {
  label: "align" | "blink" | "turn" | "hold";
  dataUrl: string;
}

export interface RawLivenessVerdict {
  live: boolean;
  samePerson: boolean;
  blinkDetected: boolean;
  turnMatched: boolean;
  spoofDetected: boolean;
  spoofSignals: string[];
  confidence: number;
  reason: string;
}

export interface LivenessReviewResult {
  passed: boolean;
  confidence: number;
  spoofSignals: string[];
  reason: string;
  userMessage: string;
  verdict?: RawLivenessVerdict;
  error?: string;
}

const LIVENESS_TIMEOUT_MS = 25_000;

const SYSTEM_LIVENESS_PROMPT = `You are a strict biometric liveness and anti-spoofing reviewer for a regulated financial KYC system.
You will receive 4 chronological webcam/phone camera frames captured over ~4 seconds during a live verification session:
- Frame 1 (align): User looking straight at the camera.
- Frame 2 (blink): User blinking (eyes closed or nearly closed).
- Frame 3 (turn): User turning their head toward the requested direction.
- Frame 4 (hold): User looking straight ahead again for their final selfie.

Your job is to detect spoofing and verify genuine liveness. Reject immediately if you detect ANY of:
- A photo of a phone, tablet, laptop, or monitor screen (screen bezels, pixel grid, moiré patterns, glass screen glare, UI chrome).
- A printed photograph or paper cutout (paper edges, flat lighting, fingers holding paper).
- A mask, mannequin, deepfake artifacts, or unnatural static/identical frames with zero micro-movement.
- Different people across frames, multiple faces competing in frame, or a face obscured by sunglasses/masks/heavy blur.
- Failure to perform the blink in Frame 2 or failure to turn the head in the requested direction in Frame 3.

Important distinction:
- Set "spoofDetected": true ONLY for presentation attacks (phone/monitor screen, printed photo, paper cutout, mask, deepfake, or literally identical frozen frames).
- If a real live person simply didn't blink clearly or didn't turn their head far enough, set "spoofDetected": false and set "blinkDetected": false or "turnMatched": false with a clear reason.

Respond with ONLY a single JSON object (no markdown fences, no commentary) matching this exact schema:
{
  "live": boolean,
  "samePerson": boolean,
  "blinkDetected": boolean,
  "turnMatched": boolean,
  "spoofDetected": boolean,
  "spoofSignals": string[],
  "confidence": number,
  "reason": string
}`;

/**
 * Extracts and validates the strict JSON verdict returned by the vision model.
 */
export function parseLivenessAiResponse(raw: string): RawLivenessVerdict | null {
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
      unknown
    >;
    const confidence = Number(parsed.confidence);
    return {
      live: parsed.live === true,
      samePerson: parsed.samePerson === true,
      blinkDetected: parsed.blinkDetected === true,
      turnMatched: parsed.turnMatched === true,
      spoofDetected: parsed.spoofDetected === true,
      spoofSignals: Array.isArray(parsed.spoofSignals)
        ? parsed.spoofSignals
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .slice(0, 10)
        : [],
      confidence: Number.isFinite(confidence)
        ? Math.max(0, Math.min(1, confidence))
        : 0,
      reason:
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim()
          : "No reason provided",
    };
  } catch {
    return null;
  }
}

const PHYSICAL_SPOOF_RE =
  /screen|bezel|moir[eé]|photo|paper|print|mask|deepfake|monitor|phone|tablet|cutout|mannequin|replay|glare/i;

/**
 * Evaluates a parsed AI liveness verdict against Jumpa's strict acceptance thresholds.
 * Prioritizes specific, actionable gesture feedback (blink / head turn / same person)
 * unless a physical presentation spoof (screen/photo/mask) was detected.
 */
export function evaluateLivenessVerdict(
  verdict: RawLivenessVerdict,
  minConfidence = environment.KYC_LIVENESS_MIN_CONFIDENCE,
): LivenessReviewResult {
  const hasPhysicalSpoof =
    verdict.spoofDetected &&
    (verdict.spoofSignals.length === 0 ||
      verdict.spoofSignals.some((s) => PHYSICAL_SPOOF_RE.test(s)));

  if (hasPhysicalSpoof) {
    return {
      passed: false,
      confidence: verdict.confidence,
      spoofSignals: verdict.spoofSignals,
      reason: verdict.reason,
      verdict,
      userMessage:
        "We could not confirm a live person. Please look directly into your camera in good lighting — photos and screens are not allowed.",
    };
  }

  if (!verdict.samePerson) {
    return {
      passed: false,
      confidence: verdict.confidence,
      spoofSignals: verdict.spoofSignals,
      reason: verdict.reason,
      verdict,
      userMessage:
        "Please make sure only your own face stays clearly visible throughout the liveness check.",
    };
  }

  if (!verdict.blinkDetected) {
    return {
      passed: false,
      confidence: verdict.confidence,
      spoofSignals: verdict.spoofSignals,
      reason: verdict.reason,
      verdict,
      userMessage:
        "We couldn't clearly see your blink. Please blink slowly once in good lighting and try again.",
    };
  }

  if (!verdict.turnMatched) {
    return {
      passed: false,
      confidence: verdict.confidence,
      spoofSignals: verdict.spoofSignals,
      reason: verdict.reason,
      verdict,
      userMessage:
        "Please turn your head further in the direction shown on screen so your profile is clearly visible, then try again.",
    };
  }

  if (verdict.spoofDetected || !verdict.live || verdict.confidence < minConfidence) {
    return {
      passed: false,
      confidence: verdict.confidence,
      spoofSignals: verdict.spoofSignals,
      reason: verdict.reason,
      verdict,
      userMessage:
        verdict.reason && verdict.reason !== "No reason provided"
          ? verdict.reason
          : "We couldn't confirm your liveness video clearly. Please retry in bright, even lighting.",
    };
  }

  return {
    passed: true,
    confidence: verdict.confidence,
    spoofSignals: verdict.spoofSignals,
    reason: verdict.reason,
    verdict,
    userMessage: "Liveness check passed.",
  };
}

/**
 * Sends the 4 liveness keyframes to OpenRouter Vision (ZDR) for anti-spoofing
 * and gesture verification before any paid Toden upload/verify occurs.
 *
 * Fails CLOSED if the AI service is unreachable or returns an unparseable verdict.
 */
export async function reviewKycLivenessFrames(params: {
  frames: LivenessFrameInput[];
  expectedTurnDirection: LivenessTurnDirection;
  minConfidence?: number;
}): Promise<LivenessReviewResult> {
  const apiKey = environment.OPENROUTER_API_KEY;
  if (!apiKey) {
    return {
      passed: false,
      confidence: 0,
      spoofSignals: ["ai_unavailable"],
      reason: "OPENROUTER_API_KEY is missing",
      error: "missing_api_key",
      userMessage:
        "Our liveness check service is temporarily unavailable. Please try again in a moment.",
    };
  }

  const model = environment.OPENROUTER_VISION_MODEL;
  const userContent: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  > = [
    {
      type: "text",
      text: `Review these 4 sequential liveness frames. Note that selfie cameras are often mirrored, so accept a clear head turn to the ${params.expectedTurnDirection} (either anatomical or mirrored ${params.expectedTurnDirection} turn, as long as Frame 3 shows a clear horizontal head turn compared to Frames 1 and 4). Return strict JSON only.`,
    },
  ];

  for (const frame of params.frames) {
    userContent.push({
      type: "text",
      text: `Frame (${frame.label}):`,
    });
    userContent.push({
      type: "image_url",
      image_url: { url: frame.dataUrl },
    });
  }

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://usejumpa.com",
        "X-Title": "Jumpa KYC Liveness",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_LIVENESS_PROMPT },
          { role: "user", content: userContent },
        ],
        temperature: 0.1,
        max_tokens: 400,
      }),
      signal: AbortSignal.timeout(LIVENESS_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        `[KYC Liveness AI] OpenRouter HTTP ${res.status}: ${formatOneLineError(errText)}`,
      );
      return {
        passed: false,
        confidence: 0,
        spoofSignals: ["ai_error"],
        reason: `OpenRouter returned ${res.status}`,
        error: `http_${res.status}`,
        userMessage:
          "We couldn't complete the liveness check right now. Please try again in a moment.",
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data?.choices?.[0]?.message?.content || "";
    const verdict = parseLivenessAiResponse(rawContent);

    if (!verdict) {
      console.error(
        `[KYC Liveness AI] Unparseable verdict: ${formatOneLineError(rawContent)}`,
      );
      return {
        passed: false,
        confidence: 0,
        spoofSignals: ["ai_parse_error"],
        reason: "Unparseable AI liveness verdict",
        error: "parse_error",
        userMessage:
          "We couldn't verify your liveness video right now. Please retry.",
      };
    }

    const result = evaluateLivenessVerdict(verdict, params.minConfidence);
    console.log(
      `[KYC Liveness AI] model=${model} expectedTurn=${params.expectedTurnDirection} passed=${result.passed} verdict=${formatOneLineError(verdict)}`,
    );
    return result;
  } catch (err) {
    console.error(
      `[KYC Liveness AI] Exception: ${formatOneLineError(err)}`,
    );
    return {
      passed: false,
      confidence: 0,
      spoofSignals: ["ai_timeout"],
      reason: formatOneLineError(err),
      error: "network_or_timeout",
      userMessage:
        "The liveness check timed out. Please check your connection and try again.",
    };
  }
}
