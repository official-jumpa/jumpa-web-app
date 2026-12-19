"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CameraIcon } from "@/components/ui/icons/camera";
import { CheckIcon } from "@/components/ui/icons/check";
import { EyeIcon } from "@/components/ui/icons/eye";
import { RefreshIcon } from "@/components/ui/icons/refresh";
import { ScanIcon } from "@/components/ui/icons/scan";
import { SealAlertIcon } from "@/components/ui/icons/seal-alert";
import { JumpaLoader } from "@/components/ui/jumpa-loader";

// Suppress internal MediaPipe / TFLite C++ Emscripten stdout diagnostic logs in dev mode
if (typeof window !== "undefined") {
  const origInfo = console.info;
  const origWarn = console.warn;
  console.info = (...args: unknown[]) => {
    const str = typeof args[0] === "string" ? args[0] : "";
    if (str.includes("TensorFlow Lite") || str.includes("XNNPACK")) return;
    origInfo.apply(console, args);
  };
  console.warn = (...args: unknown[]) => {
    const str = typeof args[0] === "string" ? args[0] : "";
    if (
      str.includes("face_landmarker_graph.cc") ||
      str.includes("gl_context.cc") ||
      str.includes("xnnpack")
    ) {
      return;
    }
    origWarn.apply(console, args);
  };
}

type LivenessStage =
  | "align"
  | "cooldown"
  | "blink"
  | "turn"
  | "hold"
  | "verified";

const LIVENESS_STEPS = ["Align", "Blink", "Turn", "Hold"] as const;

// Face-region luminance & sharpness thresholds (verified optimal in testing)
const MIN_FACE_LUMA = 68;
const MIN_HALF_FACE_LUMA = 48;
const MAX_HALF_FACE_DIFF = 55;
const MAX_FACE_LUMA = 232;
const MAX_BACKLIGHT_DIFF = 70;
const MIN_SHARPNESS = 18;

// Cached MediaPipe Landmarker singleton across remounts
// biome-ignore lint/suspicious/noExplicitAny: dynamic import from @mediapipe/tasks-vision
let landmarkerInstance: any = null;
// biome-ignore lint/suspicious/noExplicitAny: dynamic import from @mediapipe/tasks-vision
let landmarkerLoadingPromise: Promise<any> | null = null;

async function getFaceLandmarker() {
  if (landmarkerInstance) return landmarkerInstance;
  if (landmarkerLoadingPromise) return landmarkerLoadingPromise;

  landmarkerLoadingPromise = (async () => {
    try {
      const { FilesetResolver, FaceLandmarker } = await import(
        "@mediapipe/tasks-vision"
      );
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm",
      );
      landmarkerInstance = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "CPU",
        },
        outputFaceBlendshapes: true,
        runningMode: "VIDEO",
        numFaces: 2,
      });
      return landmarkerInstance;
    } catch (err) {
      console.warn("[MediaPipe Liveness] Could not load face landmarker:", err);
      return null;
    } finally {
      landmarkerLoadingPromise = null;
    }
  })();

  return landmarkerLoadingPromise;
}

/**
 * Measures left/right half face luminance (to catch dark rooms & harsh side shadows),
 * background luminance (backlight), and Laplacian variance sharpness on the face box.
 */
function measureFaceQuality(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  box?: { minX: number; maxX: number; minY: number; maxY: number },
): {
  faceLuma: number;
  minHalfLuma: number;
  halfDiff: number;
  bgLuma: number;
  sharpness: number;
} {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !video.videoWidth || !video.videoHeight) {
    return {
      faceLuma: 128,
      minHalfLuma: 128,
      halfDiff: 0,
      bgLuma: 128,
      sharpness: 100,
    };
  }

  const w = canvas.width;
  const h = canvas.height;
  ctx.drawImage(video, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h).data;

  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < img.length; i += 4, p += 1) {
    gray[p] = 0.2126 * img[i] + 0.7152 * img[i + 1] + 0.0722 * img[i + 2];
  }

  const x0 = box
    ? Math.max(1, Math.min(w - 2, Math.floor(box.minX * w)))
    : Math.floor(w * 0.28);
  const x1 = box
    ? Math.max(x0 + 2, Math.min(w - 1, Math.ceil(box.maxX * w)))
    : Math.floor(w * 0.72);
  const y0 = box
    ? Math.max(1, Math.min(h - 2, Math.floor(box.minY * h)))
    : Math.floor(h * 0.2);
  const y1 = box
    ? Math.max(y0 + 2, Math.min(h - 1, Math.ceil(box.maxY * h)))
    : Math.floor(h * 0.75);
  const midX = Math.floor((x0 + x1) / 2);

  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  let bgSum = 0;
  let bgCount = 0;

  for (let y = 0; y < h; y += 1) {
    const rowOff = y * w;
    for (let x = 0; x < w; x += 1) {
      const val = gray[rowOff + x];
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        if (x < midX) {
          leftSum += val;
          leftCount += 1;
        } else {
          rightSum += val;
          rightCount += 1;
        }
      } else {
        bgSum += val;
        bgCount += 1;
      }
    }
  }

  const leftLuma = leftCount > 0 ? leftSum / leftCount : 128;
  const rightLuma = rightCount > 0 ? rightSum / rightCount : 128;
  const faceCount = leftCount + rightCount;
  const faceLuma = faceCount > 0 ? (leftSum + rightSum) / faceCount : 128;
  const minHalfLuma = Math.min(leftLuma, rightLuma);
  const halfDiff = Math.abs(leftLuma - rightLuma);

  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = y0; y < y1 - 1; y += 1) {
    for (let x = x0; x < x1 - 1; x += 1) {
      const c = gray[y * w + x];
      const lap =
        gray[(y - 1) * w + x] +
        gray[(y + 1) * w + x] +
        gray[y * w + (x - 1)] +
        gray[y * w + (x + 1)] -
        4 * c;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const sharpness =
    lapCount > 0 ? Math.max(0, lapSqSum / lapCount - lapMean * lapMean) : 0;

  return {
    faceLuma,
    minHalfLuma,
    halfDiff,
    bgLuma: bgCount > 0 ? bgSum / bgCount : 128,
    sharpness,
  };
}

/** Captures a wider natural mirrored JPEG (head, neck, shoulders & background). */
function captureNaturalFrame(
  video: HTMLVideoElement,
  maxWidth = 1080,
): Promise<{ url: string; blob: Blob } | null> {
  if (!video.videoWidth || !video.videoHeight) return Promise.resolve(null);

  const vidW = video.videoWidth;
  const vidH = video.videoHeight;
  const scale = Math.min(1, maxWidth / vidW);
  const outW = Math.max(1, Math.round(vidW * scale));
  const outH = Math.max(1, Math.round(vidH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.translate(outW, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, outW, outH);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) =>
        resolve(blob ? { url: URL.createObjectURL(blob), blob } : null),
      "image/jpeg",
      0.92,
    );
  });
}

/**
 * Step 3 — Live selfie with strict auto-capture MediaPipe liveness:
 * - CTA hidden while scanning (no manual bypass).
 * - Both-halves face lighting, backlight, and Laplacian sharpness gates.
 * - Captures 4 sharp natural-framed keyframes bound to server liveness challenge.
 */
export function KycCaptureScreen({
  initialMediaId,
  initialPreview,
  onDone,
}: {
  initialMediaId?: string | null;
  initialPreview?: string | null;
  onDone: (data: { mediaId: string; previewUrl?: string }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const qualityCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Server challenge + keyframe blobs
  const challengeIdRef = useRef<string | null>(null);
  const frameAlignRef = useRef<Blob | null>(null);
  const frameBlinkRef = useRef<Blob | null>(null);
  const frameTurnRef = useRef<Blob | null>(null);
  const finalBlobRef = useRef<Blob | null>(null);

  const [preview, setPreview] = useState<string | null>(initialPreview ?? null);
  const [uploadedMediaId, setUploadedMediaId] = useState<string | null>(
    initialMediaId ?? null,
  );
  const [cameraState, setCameraState] = useState<
    "idle" | "requesting" | "ready" | "denied" | "unsupported"
  >("idle");
  const [detectorState, setDetectorState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");

  const [livenessStage, setLivenessStage] = useState<LivenessStage>("align");
  const [turnDirection, setTurnDirection] = useState<"left" | "right">("right");
  const turnDirectionRef = useRef<"left" | "right">(turnDirection);
  turnDirectionRef.current = turnDirection;

  const [feedback, setFeedback] = useState("Center your face in the oval");
  const [lightingWarning, setLightingWarning] = useState<string | null>(null);
  const [cooldownMessage, setCooldownMessage] = useState<string | null>(null);
  const [isFaceCentered, setIsFaceCentered] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [showFlash, setShowFlash] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState("idle");
  };

  const fetchLivenessChallenge = async () => {
    try {
      const res = await fetch("/api/v1/kyc/liveness-challenge");
      if (!res.ok) return;
      const data = (await res.json()) as {
        challengeId?: string;
        turnDirection?: "left" | "right";
      };
      if (data.challengeId) challengeIdRef.current = data.challengeId;
      if (data.turnDirection === "left" || data.turnDirection === "right") {
        setTurnDirection(data.turnDirection);
        turnDirectionRef.current = data.turnDirection;
      }
    } catch (err) {
      console.warn("[KYC] Error fetching liveness challenge:", err);
    }
  };

  const startCamera = async () => {
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setCameraState("unsupported");
      return;
    }

    stopCamera();
    setCameraState("requesting");
    setLightingWarning(null);
    setUploadError(null);
    frameAlignRef.current = null;
    frameBlinkRef.current = null;
    frameTurnRef.current = null;
    finalBlobRef.current = null;
    void fetchLivenessChallenge();

    try {
      const stream = await media.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState("ready");
    } catch (err) {
      console.warn("[KycCapture] Camera permission denied:", err);
      setCameraState("denied");
    }
  };

  useEffect(() => {
    if (!preview && !uploadedMediaId) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, uploadedMediaId]);

  useEffect(() => {
    if (preview || uploadedMediaId || cameraState !== "ready") return;

    if (!qualityCanvasRef.current) {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 96;
      qualityCanvasRef.current = c;
    }

    let cancelled = false;
    let currentStage: LivenessStage = "align";
    let steadyAlignFrames = 0;
    let eyesClosed = false;
    let blinkCaptured = false;
    let steadyTurnFrames = 0;
    let holdStartMs: number | null = null;
    let prevAnchor: { x: number; y: number } | null = null;
    let cooldownUntil = 0;
    let nextStageAfterCooldown: Exclude<LivenessStage, "cooldown"> | null = null;
    let lastVideoTime = -1;
    let lastQualityCheckMs = 0;
    let latestQuality = {
      faceLuma: 128,
      minHalfLuma: 128,
      halfDiff: 0,
      bgLuma: 128,
      sharpness: 100,
    };

    setLivenessStage("align");
    setIsFaceCentered(false);
    setHoldProgress(0);
    setCooldownMessage(null);
    setLightingWarning(null);
    setFeedback("Loading face check…");
    setDetectorState("loading");

    async function boot() {
      const landmarker = await getFaceLandmarker();
      if (cancelled) return;

      if (!landmarker) {
        setDetectorState("error");
        setFeedback("Could not load face detector. Check your connection");
        return;
      }

      setDetectorState("ready");
      setFeedback("Center your face in the oval");

      const tick = () => {
        if (cancelled) return;
        const video = videoRef.current;

        if (
          video &&
          video.readyState >= 2 &&
          video.currentTime !== lastVideoTime
        ) {
          lastVideoTime = video.currentTime;
          const nowMs = performance.now();

          if (currentStage === "cooldown") {
            if (nowMs >= cooldownUntil) {
              const target = nextStageAfterCooldown ?? "align";
              currentStage = target;
              setLivenessStage(target);
              setCooldownMessage(null);
              nextStageAfterCooldown = null;
              if (target === "hold") {
                holdStartMs = null;
                prevAnchor = null;
                setHoldProgress(0);
              }
            }
            rafRef.current = requestAnimationFrame(tick);
            return;
          }

          try {
            const results = landmarker.detectForVideo(video, nowMs);
            const allFaces = results?.faceLandmarks ?? [];

            if (allFaces.length > 1) {
              setFeedback("Only one person should be in frame");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }

            const landmarks = allFaces[0];
            const blendshapes = results?.faceBlendshapes?.[0]?.categories ?? [];

            if (!landmarks || landmarks.length === 0) {
              if (qualityCanvasRef.current && nowMs - lastQualityCheckMs > 250) {
                lastQualityCheckMs = nowMs;
                latestQuality = measureFaceQuality(
                  video,
                  qualityCanvasRef.current,
                );
              }
              if (latestQuality.faceLuma < MIN_FACE_LUMA) {
                setLightingWarning("Too dark — move to a brighter area");
              } else {
                setLightingWarning(null);
              }
              setFeedback("Position your face inside the oval");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              eyesClosed = false;
              blinkCaptured = false;
              steadyTurnFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }

            let minX = 1;
            let maxX = 0;
            let minY = 1;
            let maxY = 0;
            for (let i = 0; i < landmarks.length; i++) {
              const pt = landmarks[i];
              if (pt.x < minX) minX = pt.x;
              if (pt.x > maxX) maxX = pt.x;
              if (pt.y < minY) minY = pt.y;
              if (pt.y > maxY) maxY = pt.y;
            }
            const faceWidth = maxX - minX;

            if (qualityCanvasRef.current && nowMs - lastQualityCheckMs > 200) {
              lastQualityCheckMs = nowMs;
              latestQuality = measureFaceQuality(
                video,
                qualityCanvasRef.current,
                { minX, maxX, minY, maxY },
              );
            }

            const isFaceTooDark = latestQuality.faceLuma < MIN_FACE_LUMA;
            const isHalfShadowed =
              latestQuality.minHalfLuma < MIN_HALF_FACE_LUMA ||
              (latestQuality.halfDiff > MAX_HALF_FACE_DIFF &&
                latestQuality.minHalfLuma < 72);
            const isBacklit =
              latestQuality.bgLuma - latestQuality.faceLuma >
                MAX_BACKLIGHT_DIFF && latestQuality.faceLuma < 100;
            const isTooBright = latestQuality.faceLuma > MAX_FACE_LUMA;
            const isSharp = latestQuality.sharpness >= MIN_SHARPNESS;

            if (isFaceTooDark) {
              setLightingWarning("Face is too dark — face a light source");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              steadyTurnFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }
            if (isHalfShadowed) {
              setLightingWarning("Even out lighting on both sides of your face");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              steadyTurnFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }
            if (isBacklit) {
              setLightingWarning("Avoid bright light behind you");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              steadyTurnFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }
            if (isTooBright) {
              setLightingWarning("Too bright — reduce direct glare");
              setIsFaceCentered(false);
              steadyAlignFrames = 0;
              steadyTurnFrames = 0;
              holdStartMs = null;
              setHoldProgress(0);
              rafRef.current = requestAnimationFrame(tick);
              return;
            }
            setLightingWarning(null);

            const vidW = video.videoWidth || 1280;
            const vidH = video.videoHeight || 720;
            const vidAspect = vidW / vidH;
            const targetAspect = 4 / 5;

            let visibleSpanX = 1;
            let visibleMinX = 0;
            if (vidAspect > targetAspect) {
              visibleSpanX = targetAspect / vidAspect;
              visibleMinX = (1 - visibleSpanX) / 2;
            }

            const nose = landmarks[1] || landmarks[4];
            const leftEyeOuter = landmarks[33];
            const rightEyeOuter = landmarks[263];
            const leftCheek = landmarks[234];
            const rightCheek = landmarks[454];

            const eyeMidX =
              leftEyeOuter && rightEyeOuter
                ? (leftEyeOuter.x + rightEyeOuter.x) / 2
                : (minX + maxX) / 2;
            const eyeMidY =
              leftEyeOuter && rightEyeOuter
                ? (leftEyeOuter.y + rightEyeOuter.y) / 2
                : (minY + maxY) / 2;

            const anchorRawX = nose
              ? nose.x * 0.65 + eyeMidX * 0.35
              : (minX + maxX) / 2;
            const anchorRawY = nose
              ? nose.y * 0.55 + eyeMidY * 0.45
              : (minY + maxY) / 2;

            const visualX = 1 - (anchorRawX - visibleMinX) / visibleSpanX;
            const visualY = anchorRawY;
            const faceWidthInOval = faceWidth / visibleSpanX;

            const movementDelta = prevAnchor
              ? Math.hypot(visualX - prevAnchor.x, visualY - prevAnchor.y)
              : 0;
            prevAnchor = { x: visualX, y: visualY };
            const isStill = movementDelta < 0.015;

            const eyeTilt =
              leftEyeOuter && rightEyeOuter
                ? Math.abs(leftEyeOuter.y - rightEyeOuter.y)
                : 0;

            const cheekSpan =
              rightCheek && leftCheek
                ? Math.abs(rightCheek.x - leftCheek.x)
                : 0;
            const minCheek =
              rightCheek && leftCheek
                ? Math.min(leftCheek.x, rightCheek.x)
                : 0;
            const noseRel =
              nose && cheekSpan > 0.05
                ? (nose.x - minCheek) / cheekSpan
                : 0.5;

            const getScore = (name: string) =>
              // biome-ignore lint/suspicious/noExplicitAny: MediaPipe blendshape category
              blendshapes.find((c: any) => c.categoryName === name)?.score ?? 0;
            const blinkLeft = getScore("eyeBlinkLeft");
            const blinkRight = getScore("eyeBlinkRight");

            const dx = visualX - 0.5;
            const dy = visualY - 0.43;
            const distFromCenter = Math.sqrt(
              (dx / 0.11) ** 2 + (dy / 0.12) ** 2,
            );

            let alignMsg = "Hold steady";
            let centered = true;

            if (faceWidthInOval < 0.24) {
              alignMsg = "Move a little closer";
              centered = false;
            } else if (faceWidthInOval > 0.56) {
              alignMsg = "Move back slightly";
              centered = false;
            } else if (distFromCenter > 1.0) {
              if (dx < -0.07) alignMsg = "Move slightly right";
              else if (dx > 0.07) alignMsg = "Move slightly left";
              else if (dy < -0.08) alignMsg = "Move slightly down";
              else if (dy > 0.08) alignMsg = "Move slightly up";
              else alignMsg = "Center your face in the oval";
              centered = false;
            } else if (eyeTilt > 0.05) {
              alignMsg = "Keep your head level";
              centered = false;
            } else if (Math.abs(noseRel - 0.5) > 0.11) {
              alignMsg = "Look straight at the camera";
              centered = false;
            }

            setIsFaceCentered(centered);

            if (currentStage === "align") {
              if (!centered) {
                setFeedback(alignMsg);
                steadyAlignFrames = 0;
              } else if (!isStill) {
                setFeedback("Hold still…");
                steadyAlignFrames = Math.max(0, steadyAlignFrames - 1);
              } else if (!isSharp) {
                setFeedback("Hold steady for a clearer image");
              } else {
                setFeedback("Hold steady…");
                steadyAlignFrames += 1;
                if (steadyAlignFrames >= 18) {
                  void captureNaturalFrame(video, 640).then((cap) => {
                    if (cap) {
                      frameAlignRef.current = cap.blob;
                      URL.revokeObjectURL(cap.url);
                    }
                  });
                  currentStage = "cooldown";
                  setLivenessStage("cooldown");
                  nextStageAfterCooldown = "blink";
                  cooldownUntil = nowMs + 850;
                  setCooldownMessage("Face aligned");
                }
              }
            } else if (currentStage === "blink") {
              setFeedback("Blink both eyes");
              if (blinkLeft > 0.5 && blinkRight > 0.5) {
                eyesClosed = true;
                if (!blinkCaptured && isStill) {
                  blinkCaptured = true;
                  void captureNaturalFrame(video, 640).then((cap) => {
                    if (cap) {
                      frameBlinkRef.current = cap.blob;
                      URL.revokeObjectURL(cap.url);
                    }
                  });
                }
              }
              if (eyesClosed && blinkLeft < 0.25 && blinkRight < 0.25) {
                eyesClosed = false;
                blinkCaptured = false;
                currentStage = "cooldown";
                setLivenessStage("cooldown");
                nextStageAfterCooldown = "turn";
                cooldownUntil = nowMs + 850;
                setCooldownMessage("Blink verified");
              }
            } else if (currentStage === "turn") {
              const want = turnDirectionRef.current;
              const turnedRight = 0.5 - noseRel > 0.23;
              const turnedLeft = noseRel - 0.5 > 0.23;
              const matched = want === "right" ? turnedRight : turnedLeft;
              const wrongWay = want === "right" ? turnedLeft : turnedRight;

              if (wrongWay) {
                setFeedback(`Turn the other way — slightly ${want}`);
                steadyTurnFrames = 0;
              } else if (!matched) {
                setFeedback(`Turn your head slightly ${want}`);
                steadyTurnFrames = 0;
              } else if (!isStill) {
                setFeedback("Hold that turn for a moment…");
              } else if (!isSharp) {
                setFeedback("Hold steady for a clearer image");
              } else {
                setFeedback("Hold that turn…");
                steadyTurnFrames += 1;
                if (steadyTurnFrames >= 8) {
                  void captureNaturalFrame(video, 640).then((cap) => {
                    if (cap) {
                      frameTurnRef.current = cap.blob;
                      URL.revokeObjectURL(cap.url);
                    }
                  });
                  currentStage = "cooldown";
                  setLivenessStage("cooldown");
                  nextStageAfterCooldown = "hold";
                  cooldownUntil = nowMs + 850;
                  setCooldownMessage("Head turn verified");
                }
              }
            } else if (currentStage === "hold") {
              const eyesOpen = blinkLeft < 0.32 && blinkRight < 0.32;
              const lookingForward = Math.abs(noseRel - 0.5) <= 0.11;
              const ok =
                distFromCenter <= 1.0 &&
                faceWidthInOval >= 0.24 &&
                faceWidthInOval <= 0.56 &&
                isStill &&
                isSharp &&
                eyeTilt <= 0.05 &&
                lookingForward &&
                eyesOpen;

              if (ok) {
                setFeedback("Hold still — capturing…");
                if (!holdStartMs) holdStartMs = nowMs;
                const elapsed = nowMs - holdStartMs;
                const pct = Math.min(100, Math.round((elapsed / 1000) * 100));
                setHoldProgress(pct);

                if (elapsed >= 1000) {
                  currentStage = "verified";
                  setLivenessStage("verified");
                  setFeedback("Liveness confirmed");
                  setShowFlash(true);
                  void captureNaturalFrame(video, 1080).then((cap) => {
                    if (!cap) return;
                    stopCamera();
                    finalBlobRef.current = cap.blob;
                    setPreview(cap.url);
                  });
                  setTimeout(() => setShowFlash(false), 240);
                  return;
                }
              } else {
                holdStartMs = null;
                setHoldProgress(0);
                if (!lookingForward) setFeedback("Look straight at the camera");
                else if (faceWidthInOval > 0.56 || distFromCenter > 1.0)
                  setFeedback(alignMsg);
                else if (!isStill) setFeedback("Hold completely still");
                else if (!isSharp) setFeedback("Hold steady for a clearer image");
                else if (!eyesOpen) setFeedback("Keep your eyes open");
              }
            }
          } catch {
            // Ignore transient frame hiccup
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    }

    void boot();

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, uploadedMediaId, cameraState]);

  const handleRetake = () => {
    if (preview && preview !== initialPreview) {
      URL.revokeObjectURL(preview);
    }
    setPreview(null);
    setUploadedMediaId(null);
    finalBlobRef.current = null;
    setUploadError(null);
    setHoldProgress(0);
    setCooldownMessage(null);
    setLightingWarning(null);
  };

  const handleSaveAndContinue = async () => {
    if (uploading) return;

    // Already uploaded earlier in this session
    if (uploadedMediaId && !finalBlobRef.current) {
      onDone({ mediaId: uploadedMediaId, previewUrl: preview || undefined });
      return;
    }

    if (!finalBlobRef.current) return;

    setUploading(true);
    setUploadError(null);

    try {
      const file = new File(
        [finalBlobRef.current],
        `selfie_${Date.now()}.jpeg`,
        { type: "image/jpeg", lastModified: Date.now() },
      );

      const fd = new FormData();
      fd.append("file", file);
      fd.append("type", "selfie");
      if (challengeIdRef.current) {
        fd.append("challengeId", challengeIdRef.current);
      }
      if (frameAlignRef.current) {
        fd.append("frameAlign", frameAlignRef.current, "align.jpeg");
      }
      if (frameBlinkRef.current) {
        fd.append("frameBlink", frameBlinkRef.current, "blink.jpeg");
      }
      if (frameTurnRef.current) {
        fd.append("frameTurn", frameTurnRef.current, "turn.jpeg");
      }

      const res = await fetch("/api/v1/kyc/upload", {
        method: "POST",
        body: fd,
      });

      const data = (await res.json().catch(() => ({}))) as {
        mediaId?: string;
        error?: string;
      };

      if (res.ok && data.mediaId) {
        setUploadedMediaId(data.mediaId);
        onDone({ mediaId: data.mediaId, previewUrl: preview || undefined });
      } else {
        setUploadError(
          (data.error || "Could not verify selfie. Retake and try again").replace(
            /\.+$/,
            "",
          ),
        );
      }
    } catch {
      setUploadError("Connection error while uploading. Try again");
    } finally {
      setUploading(false);
    }
  };

  const blocked = cameraState === "denied" || cameraState === "unsupported";
  const live = !preview && !uploadedMediaId && cameraState === "ready";
  const hasSavedSelfie = Boolean(preview || uploadedMediaId);

  const stepIndex =
    livenessStage === "align" || livenessStage === "cooldown"
      ? livenessStage === "cooldown" && cooldownMessage === "Blink verified"
        ? 2
        : livenessStage === "cooldown" &&
            cooldownMessage === "Head turn verified"
          ? 3
          : livenessStage === "cooldown" && cooldownMessage === "Face aligned"
            ? 1
            : 0
      : livenessStage === "blink"
        ? 1
        : livenessStage === "turn"
          ? 2
          : livenessStage === "hold"
            ? 3
            : 4;

  const isGood =
    !lightingWarning &&
    (hasSavedSelfie ||
      Boolean(cooldownMessage) ||
      livenessStage === "hold" ||
      livenessStage === "verified" ||
      (livenessStage === "align" && isFaceCentered));

  const statusText = lightingWarning ?? cooldownMessage ?? feedback;

  return (
    <>
      <div className="flex flex-1 flex-col">
        <h1 className="mt-5.5 text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900">
          Take a live selfie
        </h1>
        <p className="mt-1.5 text-sm leading-5 text-jumpa-grey-500">
          Hold your phone at arm’s length in even lighting. Your photo captures
          automatically once verified
        </p>

        <div className="mt-5 flex flex-1 flex-col items-center justify-center gap-3.5">
          {preview ? (
            <div className="relative w-full max-w-[300px] overflow-hidden rounded-[22px] border border-[#e2d9f3] bg-[#161122] shadow-sm">
              {/* biome-ignore lint/performance/noImgElement: local blob URL preview */}
              <img
                src={preview}
                alt="Captured selfie"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          ) : uploadedMediaId ? (
            <div className="flex h-[240px] w-full max-w-[300px] flex-col items-center justify-center gap-2 rounded-[22px] border border-[#bbf7d0] bg-[#f6fef9] px-6 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-[#dcfce7] text-[#15803d]">
                <CheckIcon aria-hidden="true" className="size-6" />
              </span>
              <span className="text-sm font-semibold text-jumpa-neutral-900">
                Selfie saved
              </span>
            </div>
          ) : (
            <div
              className={`relative flex h-[305px] w-[244px] items-center justify-center overflow-hidden rounded-[50%] border-[2.5px] bg-[radial-gradient(circle_at_50%_35%,#2a223c_0%,#161122_100%)] transition-[border-color,box-shadow] duration-200 ${
                lightingWarning
                  ? "border-jumpa-danger"
                  : isGood
                    ? "border-[#16a34a] shadow-[0_0_0_6px_rgba(22,163,74,0.12)]"
                    : live && detectorState === "ready"
                      ? "border-jumpa-primary-600 shadow-[0_0_0_6px_rgba(143,18,255,0.12)]"
                      : "border-[#d9c8fa]"
              }`}
            >
              {blocked ? (
                <div className="flex flex-col items-center gap-2 px-6 text-center text-white">
                  <span className="flex size-12 items-center justify-center rounded-full bg-red-500/20 text-red-400">
                    <SealAlertIcon className="size-6" />
                  </span>
                  <p className="text-sm font-semibold">Camera access needed</p>
                  <p className="text-xs text-white/70">
                    Allow camera access in your browser to complete the live
                    check
                  </p>
                </div>
              ) : (
                <div className="relative size-full">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="size-full -scale-x-100 object-cover"
                  />

                  {cameraState === "requesting" && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#161122]/85 text-white">
                      <RefreshIcon className="size-6 animate-spin text-jumpa-primary-400" />
                      <span className="text-xs text-white/80">
                        Starting camera…
                      </span>
                    </div>
                  )}

                  {/* Face alignment guide */}
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                    <svg
                      viewBox="0 0 200 250"
                      className={`h-[72%] w-[64%] text-white transition-opacity duration-200 ${
                        isFaceCentered ? "opacity-90" : "opacity-45"
                      }`}
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <title>Face alignment guide</title>
                      <ellipse
                        cx="100"
                        cy="108"
                        rx="52"
                        ry="68"
                        stroke="currentColor"
                        strokeWidth={isFaceCentered ? "2" : "1.4"}
                        strokeDasharray={isFaceCentered ? "none" : "6 7"}
                        strokeLinecap="round"
                      />
                      {[
                        "M100 30V40",
                        "M100 176V186",
                        "M38 108H48",
                        "M152 108H162",
                      ].map((d) => (
                        <path
                          key={d}
                          d={d}
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      ))}
                    </svg>
                  </div>

                  {showFlash && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20 bg-white/90"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4-segment liveness progress rail */}
          {!hasSavedSelfie && (
            <div className="flex w-full max-w-[260px] items-center gap-1.5">
              {LIVENESS_STEPS.map((label, idx) => {
                const done = idx < stepIndex;
                const current = idx === stepIndex;
                const fill = done
                  ? 100
                  : !current
                    ? 0
                    : livenessStage === "hold"
                      ? holdProgress
                      : detectorState === "ready" && !lightingWarning
                        ? 35
                        : 0;
                return (
                  <span
                    key={label}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-[#ece6f8]"
                  >
                    <span
                      className={`block h-full rounded-full transition-[width] duration-200 ${
                        done || livenessStage === "hold"
                          ? "bg-[#16a34a]"
                          : "bg-jumpa-primary-600"
                      }`}
                      style={{ width: `${fill}%` }}
                    />
                  </span>
                );
              })}
            </div>
          )}

          {/* Live instruction pill */}
          {!hasSavedSelfie && !blocked && (
            <div
              aria-live="polite"
              className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4.5 text-[13.5px] leading-4.5 font-semibold ${
                lightingWarning
                  ? "bg-jumpa-danger-50 text-jumpa-danger"
                  : isGood
                    ? "bg-[#dcfce7] text-[#15803d]"
                    : "bg-[#f4ecff] text-jumpa-primary-600"
              }`}
            >
              {lightingWarning ? (
                <SealAlertIcon className="size-4 shrink-0" />
              ) : cooldownMessage || livenessStage === "verified" ? (
                <CheckIcon className="size-4 shrink-0" />
              ) : livenessStage === "blink" ? (
                <EyeIcon className="size-4 shrink-0" />
              ) : livenessStage === "turn" ? (
                <RefreshIcon className="size-4 shrink-0" />
              ) : livenessStage === "hold" ? (
                <CameraIcon className="size-4 shrink-0" />
              ) : (
                <ScanIcon className="size-4 shrink-0" />
              )}
              <span>{statusText}</span>
            </div>
          )}

          {hasSavedSelfie && (
            <div className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-[#dcfce7] px-4.5 text-[13.5px] leading-4.5 font-semibold text-[#15803d]">
              <CheckIcon className="size-4 shrink-0" />
              <span>Selfie confirmed</span>
            </div>
          )}

          {uploadError && (
            <p
              role="alert"
              className="mt-1 flex items-center gap-2 rounded-2xl bg-jumpa-danger-50 px-3.5 py-2.5 text-xs leading-4 font-medium text-jumpa-danger"
            >
              <SealAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              <span>{uploadError}</span>
            </p>
          )}
        </div>

        {/* Bottom CTA: hidden while live scanning; shown only when verified or camera blocked */}
        {(hasSavedSelfie || blocked) && (
          <div className="mt-auto flex flex-col items-center gap-2.5 pt-6">
            {hasSavedSelfie ? (
              <>
                <Button
                  type="button"
                  variant="gradient"
                  onClick={handleSaveAndContinue}
                  disabled={uploading}
                  className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
                >
                  {uploading ? (
                    <span className="flex items-center gap-2">
                      <RefreshIcon
                        aria-hidden="true"
                        className="size-4 animate-spin"
                      />
                      Verifying selfie…
                    </span>
                  ) : (
                    "Save & continue"
                  )}
                </Button>
                <button
                  type="button"
                  onClick={handleRetake}
                  disabled={uploading}
                  className="tap cursor-pointer py-1.5 text-[13.5px] font-medium text-jumpa-grey-500 transition-colors hover:text-jumpa-neutral-900 disabled:opacity-50"
                >
                  Retake selfie
                </button>
              </>
            ) : (
              <Button
                type="button"
                variant="gradient"
                onClick={() => void startCamera()}
                className="h-12.5 w-full cursor-pointer text-[15px]"
              >
                <span className="flex items-center gap-2">
                  <CameraIcon aria-hidden="true" className="size-4.5" />
                  Allow camera
                </span>
              </Button>
            )}
          </div>
        )}
      </div>

      {uploading && (
        <div className="fixed inset-0 z-50 mx-auto flex max-w-app animate-fade flex-col items-center justify-center bg-jumpa-white/90 px-4.5 backdrop-blur-sm">
          <JumpaLoader label="Verifying selfie" className="size-28" />
          <p className="mt-4 animate-pulse text-sm font-semibold text-jumpa-neutral-900">
            Verifying selfie…
          </p>
          <span className="mt-1 text-xs text-jumpa-grey-500">
            Please wait a moment
          </span>
        </div>
      )}
    </>
  );
}
