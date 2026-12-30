import { readToken } from "@/lib/read-token";

const WIDTH = 720;
const HEIGHT = 900;
const QR = 500;
const FACE = "-apple-system, BlinkMacSystemFont, sans-serif";

/** Draws the Pay Me code as a white card with the name and tag on it, and downloads it. */
export function saveQrCard({
  qr,
  name,
  handle,
  caption,
  fileName,
}: {
  qr: HTMLCanvasElement;
  name: string;
  handle: string;
  caption: string;
  fileName: string;
}): boolean {
  const card = document.createElement("canvas");
  card.width = WIDTH;
  card.height = HEIGHT;
  const ctx = card.getContext("2d");
  if (!ctx) return false;

  const line = (
    text: string,
    y: number,
    font: string,
    color: `--${string}`,
  ) => {
    ctx.font = `${font} ${FACE}`;
    ctx.fillStyle = readToken(color);
    ctx.fillText(text, WIDTH / 2, y);
  };

  ctx.fillStyle = readToken("--color-jumpa-white");
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = "center";
  line(name, 86, "600 24px", "--color-jumpa-plum-500");
  line(handle, 148, "700 40px", "--color-jumpa-plum-950");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, (WIDTH - QR) / 2, 200, QR, QR);
  line(caption, 780, "500 24px", "--color-jumpa-plum-500");

  const link = document.createElement("a");
  link.download = fileName;
  link.href = card.toDataURL("image/png");
  link.click();
  return true;
}
