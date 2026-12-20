"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import {
  QrConfirmSheet,
  type QrConfirmState,
} from "@/components/send/qr-confirm-sheet";
import { QrPayMe } from "@/components/send/qr-pay-me";
import { QrCodeAltIcon } from "@/components/ui/icons/qr-code-alt";
import { coverCrop } from "@/lib/camera-crop";
import type { JumpaRecipient } from "@/lib/jumpa-send";
import {
  normalizeJumpaTag,
  parseQrPayload,
  QR_PAY_PREFILL_KEY,
} from "@/lib/qr-pay";

/** How often a frame is read. Faster than this buys nothing and costs battery. */
const SCAN_MS = 180;

type Tab = "scan" | "pay-me";
type Phase = "starting" | "scanning" | "denied" | "unsupported";

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
};
type BarcodeDetectorCtor = new (options?: {
  formats: string[];
}) => BarcodeDetectorLike;

/** Reads a QR code from a canvas holding the viewfinder's part of the feed. */
type Decode = (canvas: HTMLCanvasElement) => Promise<string | null>;

/** The one 2D context of the scan canvas; both decoders and the capture share it. */
function scanContext(canvas: HTMLCanvasElement) {
  return canvas.getContext("2d", { willReadFrequently: true });
}

/**
 * Chromium decodes QR natively; iOS Safari ships no `BarcodeDetector`, so jsQR
 * is loaded on demand there rather than in everyone's bundle.
 */
async function createDecoder(): Promise<Decode> {
  const Detector = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  ).BarcodeDetector;

  if (Detector) {
    try {
      const detector = new Detector({ formats: ["qr_code"] });
      return async (canvas) => {
        try {
          const codes = await detector.detect(canvas);
          return codes[0]?.rawValue ?? null;
        } catch {
          return null;
        }
      };
    } catch {
      // Present but without QR support — fall through to jsQR.
    }
  }

  const { default: jsQR } = await import("jsqr");
  return async (canvas) => {
    const context = scanContext(canvas);
    if (!context) return null;
    const { width, height } = canvas;
    const frame = context.getImageData(0, 0, width, height);
    return (
      jsQR(frame.data, width, height, { inversionAttempts: "dontInvert" })
        ?.data ?? null
    );
  };
}

/**
 * Copies the part of the feed inside the viewfinder onto `canvas`, so a code
 * elsewhere in the camera's view is never read. False until the feed has a size.
 */
function captureViewfinder(
  video: HTMLVideoElement,
  viewfinder: HTMLElement,
  canvas: HTMLCanvasElement,
): boolean {
  const crop = coverCrop(
    { width: video.videoWidth, height: video.videoHeight },
    video.getBoundingClientRect(),
    viewfinder.getBoundingClientRect(),
  );
  const context = crop && scanContext(canvas);
  if (!crop || !context) return false;

  // Resizing clears the canvas, so only do it when the crop changes.
  if (canvas.width !== crop.width) canvas.width = crop.width;
  if (canvas.height !== crop.height) canvas.height = crop.height;
  context.drawImage(
    video,
    crop.left,
    crop.top,
    crop.width,
    crop.height,
    0,
    0,
    crop.width,
    crop.height,
  );
  return true;
}

/** Decode a QR code from an uploaded Album image using jsQR. */
async function decodeImageFile(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    // Cap large camera roll photos for fast decoding
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return (
      jsQR(frame.data, canvas.width, canvas.height, {
        inversionAttempts: "attemptBoth",
      })?.data ?? null
    );
  } finally {
    bitmap.close();
  }
}

/** Wallets encode a `stellar:`/`ethereum:` URI as often as a bare address. */
export function readAddress(raw: string): string {
  const text = raw.trim();
  const uri = text.match(/^(?!https?:)[a-z][a-z0-9+.-]*:([^?#@\s]+)/i);
  return (uri ? uri[1] : text).trim();
}

export function ScanView({ back = "/home" }: { back?: string }) {
  const router = useRouter();
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const ownTag = normalizeJumpaTag(profile?.jumpaTag || auth?.user?.jumpaTag || "");
  const [tab, setTab] = useState<Tab>("scan");
  const [phase, setPhase] = useState<Phase>("starting");
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(true);
  const [confirmState, setConfirmState] = useState<QrConfirmState | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    pausedRef.current = Boolean(confirmState) || tab !== "scan";
  }, [confirmState, tab]);

  const handleDecodedRaw = useCallback(
    async (raw: string) => {
      if (pausedRef.current) return;
      pausedRef.current = true;

      const parsed = parseQrPayload(raw);

      if (parsed.kind === "wallet") {
        router.replace(`/send/wallet?address=${encodeURIComponent(parsed.address)}`);
        return;
      }

      if (parsed.kind === "unknown") {
        setConfirmState({
          status: "error",
          message: "This QR code isn't a valid Jumpa or wallet address.",
        });
        return;
      }

      if (ownTag && parsed.tag === ownTag) {
        setConfirmState({
          status: "error",
          message:
            "That's your own Jumpa QR code. Share it with someone else to receive payment.",
        });
        return;
      }

      // Jumpa Pay QR -> show verifying skeleton sheet, then resolve via /api/v1/user/lookup
      setConfirmState({
        status: "verifying",
        handle: parsed.handle,
        amount: parsed.amount,
        currency: parsed.currency,
      });

      try {
        const res = await fetch(
          `/api/v1/user/lookup?q=${encodeURIComponent(parsed.handle)}`,
          { cache: "no-store" },
        );
        const json = await res.json().catch(() => ({}));
        const list = Array.isArray(json.data) ? (json.data as JumpaRecipient[]) : [];
        const exact =
          list.find(
            (r) =>
              r.tag &&
              r.tag.replace(/^@+/, "").toLowerCase() === parsed.tag.toLowerCase(),
          ) ?? list[0];

        if (!res.ok || !exact) {
          setConfirmState({
            status: "error",
            message: json.error || `Could not find ${parsed.handle} on Jumpa.`,
          });
          return;
        }

        setConfirmState({
          status: "verified",
          recipient: exact,
          amount: parsed.amount,
          currency: parsed.currency || "NGN",
        });
      } catch {
        setConfirmState({
          status: "error",
          message: "Connection error while verifying recipient.",
        });
      }
    },
    [ownTag, router],
  );

  // Manage camera stream only while on the Scan tab
  useEffect(() => {
    if (tab !== "scan") {
      trackRef.current = null;
      setTorchOn(false);
      return;
    }

    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");

    const stop = () => {
      stopped = true;
      window.clearInterval(timer);
      trackRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setPhase("unsupported");
        return;
      }

      setPhase("starting");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch (err) {
        if (stopped) return;
        const name = err instanceof Error ? err.name : "";
        setPhase(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "denied"
            : "unsupported",
        );
        return;
      }

      if (stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const [videoTrack] = stream.getVideoTracks();
      trackRef.current = videoTrack ?? null;
      try {
        const caps = videoTrack?.getCapabilities?.() as
          | { torch?: boolean }
          | undefined;
        setTorchSupported(Boolean(caps?.torch));
      } catch {
        setTorchSupported(false);
      }

      const video = videoRef.current;
      if (!video) {
        stop();
        return;
      }

      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Autoplay quirks — playsInline handles mobile.
      }
      if (stopped) return;
      setPhase("scanning");

      const decode = await createDecoder();
      if (stopped) return;

      // One read at a time: the next capture would redraw the canvas mid-decode.
      let reading = false;
      timer = window.setInterval(async () => {
        const video = videoRef.current;
        const viewfinder = viewfinderRef.current;
        if (stopped || reading || pausedRef.current || !video || !viewfinder) {
          return;
        }
        if (!captureViewfinder(video, viewfinder, canvas)) return;
        reading = true;
        const found = await decode(canvas).finally(() => {
          reading = false;
        });
        if (found && !stopped) {
          void handleDecodedRaw(found);
        }
      }, SCAN_MS);
    })();

    return stop;
  }, [tab, handleDecodedRaw]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleAlbumFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const raw = await decodeImageFile(file);
    if (!raw) {
      setConfirmState({
        status: "error",
        message: "No QR code found in that image. Try a clearer photo.",
      });
      return;
    }
    void handleDecodedRaw(raw);
  };

  const handleContinue = () => {
    if (confirmState?.status !== "verified") return;
    try {
      sessionStorage.setItem(
        QR_PAY_PREFILL_KEY,
        JSON.stringify({
          recipient: confirmState.recipient,
          amount: confirmState.amount ?? "",
          currency: confirmState.currency,
        }),
      );
    } catch {}
    router.push("/send/jumpa");
  };

  const handleBack = () => {
    if (window.history.length > 1) router.back();
    else router.push(back);
  };

  const isPayMe = tab === "pay-me";

  return (
    <div
      className={`relative flex min-h-dvh flex-col overflow-hidden px-5 pt-[calc(env(safe-area-inset-top)+18px)] ${
        isPayMe
          ? "bg-linear-to-b from-[#8A2BFF] via-[#7A1BFF] to-[#5808D8]"
          : "bg-[#0B0B10]"
      }`}
    >
      {/* Full-bleed live camera feed behind the Scan UI */}
      {!isPayMe ? (
        <video
          ref={videoRef}
          playsInline
          muted
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-80"
        />
      ) : null}
      {!isPayMe ? (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-black/45 to-black/85" />
      ) : null}

      {/* Top bar: back circle + Scan | Pay Me segmented toggle */}
      <div className="relative z-10 flex items-center justify-center">
        <button
          type="button"
          onClick={handleBack}
          aria-label="Go back"
          className={`tap absolute left-0 flex size-10 items-center justify-center rounded-full backdrop-blur-md active:scale-95 ${
            isPayMe
              ? "bg-white/18 text-jumpa-white"
              : "bg-white/12 text-jumpa-white"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className="size-5"
            aria-hidden="true"
          >
            <path
              d="M9 14L4 9L9 4M4 9H15C18.3137 9 21 11.6863 21 15C21 17.2091 19.2091 19 17 19H14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div
          className={`inline-flex rounded-pill p-1 backdrop-blur-md ${
            isPayMe ? "bg-white/20" : "bg-white/12"
          }`}
        >
          <button
            type="button"
            onClick={() => setTab("scan")}
            className={`rounded-pill px-5 py-2 text-xs font-semibold transition-all ${
              !isPayMe
                ? "bg-jumpa-white text-[#140B29]"
                : "text-jumpa-white/90"
            }`}
          >
            Scan
          </button>
          <button
            type="button"
            onClick={() => setTab("pay-me")}
            className={`rounded-pill px-5 py-2 text-xs font-semibold transition-all ${
              isPayMe
                ? "bg-jumpa-white text-[#140B29]"
                : "text-jumpa-white/85"
            }`}
          >
            Pay Me
          </button>
        </div>
      </div>

      {/* Main Content */}
      {isPayMe ? (
        <div className="relative z-10 flex flex-1 flex-col">
          <QrPayMe onSwitchToScan={() => setTab("scan")} />
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-between pt-14 pb-[calc(env(safe-area-inset-bottom)+28px)]">
          {/* Center Viewfinder + Flashlight */}
          <div className="flex flex-col items-center">
            {/* Only the feed inside this box is read for a code */}
            <div
              ref={viewfinderRef}
              className="relative flex size-58 items-center justify-center"
            >
              {/* Four white rounded corner brackets */}
              <span className="absolute top-0 left-0 size-11 rounded-tl-2xl border-t-[3.5px] border-l-[3.5px] border-jumpa-white" />
              <span className="absolute top-0 right-0 size-11 rounded-tr-2xl border-t-[3.5px] border-r-[3.5px] border-jumpa-white" />
              <span className="absolute bottom-0 left-0 size-11 rounded-bl-2xl border-b-[3.5px] border-l-[3.5px] border-jumpa-white" />
              <span className="absolute right-0 bottom-0 size-11 rounded-br-2xl border-r-[3.5px] border-b-[3.5px] border-jumpa-white" />

              {/* Scanning beam on its carrier's bottom edge: the carrier sweeping -100%→0 carries it top to bottom */}
              <span
                aria-hidden="true"
                className="absolute inset-x-7 inset-y-6 -translate-y-1/2 animate-qr-beam"
              >
                <span className="absolute inset-x-0 bottom-0 h-0.75 rounded-pill bg-[#D8F911] shadow-[0_0_12px_rgba(216,249,17,0.75)]" />
              </span>
            </div>

            <p className="mt-7 text-center text-sm font-medium text-white/90">
              {phase === "denied"
                ? "Camera permission denied — use Album below"
                : phase === "unsupported"
                  ? "Camera unavailable — scan from Album below"
                  : "Scan a QR code to pay"}
            </p>

            {/* Flashlight button */}
            {torchSupported && phase === "scanning" ? (
              <button
                type="button"
                onClick={toggleTorch}
                className="tap mt-7 flex flex-col items-center gap-2.5 text-white/90 active:scale-95"
              >
                <span
                  className={`flex size-13 items-center justify-center rounded-full transition-colors ${
                    torchOn ? "bg-[#D8F911] text-[#140B29]" : "bg-white/14 text-white"
                  }`}
                >
                  <FlashlightIcon className="size-5.5" />
                </span>
                <span className="text-xs font-medium text-white/75">
                  {torchOn ? "Tap to turn light off" : "Tap to turn light on"}
                </span>
              </button>
            ) : null}
          </div>

          {/* Bottom actions: My QR + Album */}
          <div className="flex w-full items-center justify-between px-6">
            <button
              type="button"
              onClick={() => setTab("pay-me")}
              className="tap flex flex-col items-center gap-2 text-white/90 active:scale-95"
            >
              <span className="flex size-13 items-center justify-center rounded-full bg-white/14 backdrop-blur-sm">
                <QrCodeAltIcon className="size-6" />
              </span>
              <span className="text-xs font-medium">My QR</span>
            </button>

            <button
              type="button"
              onClick={() => albumInputRef.current?.click()}
              className="tap flex flex-col items-center gap-2 text-white/90 active:scale-95"
            >
              <span className="flex size-13 items-center justify-center rounded-full bg-white/14 backdrop-blur-sm">
                <AlbumIcon className="size-6" />
              </span>
              <span className="text-xs font-medium">Album</span>
            </button>

            <input
              ref={albumInputRef}
              type="file"
              accept="image/*"
              onChange={handleAlbumFile}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
          </div>
        </div>
      )}

      {confirmState ? (
        <QrConfirmSheet
          state={confirmState}
          onClose={() => {
            setConfirmState(null);
            pausedRef.current = false;
          }}
          onContinue={handleContinue}
        />
      ) : null}
    </div>
  );
}

function FlashlightIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M8 3H16V7L14 10V20C14 20.5523 13.5523 21 13 21H11C10.4477 21 10 20.5523 10 20V10L8 7V3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8 6H16" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="13.5" r="1" fill="currentColor" />
    </svg>
  );
}

function AlbumIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect
        x="3"
        y="4"
        width="18"
        height="16"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" />
      <path
        d="M4 17L9.5 12L13.5 15.5L16.5 13L20 17"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
