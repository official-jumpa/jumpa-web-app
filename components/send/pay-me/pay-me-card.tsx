"use client";

import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";
import type { PayMeAmount } from "@/components/send/pay-me/set-amount-sheet";
import { CountryFlag } from "@/components/ui/country-flag";
import { toast } from "@/components/ui/toast";
import { buildJumpaPayQr, formatJumpaHandle } from "@/lib/qr-pay";
import { readToken } from "@/lib/read-token";
import { saveQrCard } from "@/lib/save-qr-card";

/** Drawn at twice its size on screen, so it stays crisp there and in the saved picture. */
const QR_PX = 480;
const MARK = {
  src: "/logo/mark/purple.png",
  width: 96,
  height: 46,
  excavate: true,
};

const ACTION =
  "tap flex h-15 flex-1 items-center justify-center text-base leading-5 font-bold tracking-jumpa-snug text-jumpa-plum-950 active:opacity-60";

/** White card with the user's name, tag and code. */
export function PayMeCard({
  tag,
  name,
  flagCode,
  request,
  onSetAmount,
}: {
  tag: string;
  name: string;
  flagCode: string | null;
  request: PayMeAmount | null;
  onSetAmount: () => void;
}) {
  const codeRef = useRef<HTMLCanvasElement>(null);
  const [ink] = useState(() => readToken("--color-jumpa-plum-950"));
  const handle = formatJumpaHandle(tag);
  const caption = request
    ? `Scan to pay ${request.currency} ${Number(request.amount).toLocaleString("en-US")} on Jumpa`
    : "Scan to pay me on Jumpa";

  const save = () => {
    const saved =
      codeRef.current &&
      saveQrCard({
        qr: codeRef.current,
        name,
        handle,
        caption,
        fileName: `${tag}-qr.png`,
      });
    if (saved) toast.success("QR saved to your device");
    else toast.error("Couldn't save your QR", "Please try again.");
  };

  return (
    <section className="flex w-full shrink-0 flex-col items-center rounded-ticket bg-jumpa-white px-5 pt-8.5 pb-5.75">
      <div className="relative flex h-6 w-full items-center justify-center">
        <p className="max-w-3/4 truncate text-body leading-5 text-jumpa-plum-950/70">
          {name}
        </p>
        {flagCode ? (
          <span className="absolute right-0">
            <CountryFlag code={flagCode} className="size-6" />
          </span>
        ) : null}
      </div>
      <h1 className="mt-3 w-full truncate text-center text-u-7/9 font-bold text-jumpa-plum-950">
        {handle}
      </h1>

      <div className="mt-4 size-60">
        <QRCodeCanvas
          ref={codeRef}
          value={buildJumpaPayQr({ tag, ...request })}
          size={QR_PX}
          level="H"
          fgColor={ink}
          bgColor="transparent"
          imageSettings={MARK}
          style={{ width: "100%", height: "100%" }}
        />
      </div>
      <p
        key={caption}
        className="mt-5.25 animate-fade text-center text-note leading-4.5 text-jumpa-plum-500"
      >
        {caption}
      </p>

      <div className="mt-8.25 flex w-full items-center border-t border-jumpa-lavender-125 pt-5.75">
        <button type="button" onClick={onSetAmount} className={ACTION}>
          {request ? "Edit Amount" : "Set Amount"}
        </button>
        <span aria-hidden="true" className="h-15 w-px bg-jumpa-lavender-125" />
        <button type="button" onClick={save} className={ACTION}>
          Save QR
        </button>
      </div>
    </section>
  );
}
