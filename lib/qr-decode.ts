import { coverCrop } from "@/lib/camera-crop";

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
export async function createDecoder(): Promise<Decode> {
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
export function captureViewfinder(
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
export async function decodeImageFile(file: File): Promise<string | null> {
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
