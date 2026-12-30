"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useCallback, useRef } from "react";
import { AccountsFoundSheet } from "@/components/send/scan/accounts-found-sheet";
import { ConfirmRecipientSheet } from "@/components/send/scan/confirm-recipient-sheet";
import { DiscAction } from "@/components/send/scan/disc-action";
import { ScanBalance } from "@/components/send/scan/scan-balance";
import { Viewfinder } from "@/components/send/scan/viewfinder";
import { AlbumIcon } from "@/components/ui/icons/album";
import { FlashlightIcon } from "@/components/ui/icons/flashlight";
import { QrTilesIcon } from "@/components/ui/icons/qr-tiles";
import { type CameraPhase, useQrCamera } from "@/hooks/use-qr-camera";
import { useScanOutcome } from "@/hooks/use-scan-outcome";
import { type BankPrefill, saveBankPrefill } from "@/lib/bank-prefill";
import { cn } from "@/lib/cn";
import { saveQrPrefill } from "@/lib/jumpa-recipient";
import { decodeImageFile } from "@/lib/qr-decode";

const CAPTION: Record<CameraPhase, string> = {
  starting: "Scan a QR code to pay",
  scanning: "Scan a QR code to pay",
  denied: "Camera permission denied — use Album below",
  unsupported: "Camera unavailable — scan from Album below",
};

/**
 * The live scanner. It reads every kind of code we understand and goes to the
 * right screen; a form that opened it passes `onAccount` or `onWallet` to take
 * the result itself instead.
 */
export function ScanStage({
  glow = false,
  onMyQr,
  onAccount,
  onWallet,
}: {
  /** The two purple corner glows the bank and crypto scanners carry. */
  glow?: boolean;
  onMyQr: () => void;
  onAccount?: (account: BankPrefill) => void;
  onWallet?: (address: string) => void;
}) {
  const router = useRouter();
  const albumRef = useRef<HTMLInputElement>(null);

  const openWallet = useCallback(
    (address: string) =>
      router.replace(`/send/wallet?address=${encodeURIComponent(address)}`),
    [router],
  );
  const { outcome, read, fail, clear } = useScanOutcome(onWallet ?? openWallet);
  const { videoRef, viewfinderRef, phase, torch } = useQrCamera({
    paused: outcome !== null,
    onRead: read,
  });

  const readAlbumPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const raw = await decodeImageFile(file).catch(() => null);
    if (raw) void read(raw);
    else fail("No QR code found in that image. Try a clearer photo.");
  };

  const payAccount = (account: BankPrefill) => {
    if (onAccount) return onAccount(account);
    saveBankPrefill(account);
    router.push("/send/bank");
  };

  return (
    <>
      <video
        ref={videoRef}
        playsInline
        muted
        className={cn(
          "pointer-events-none absolute inset-0 -z-10 size-full object-cover transition-opacity duration-500 ease-jumpa",
          phase === "scanning" ? "opacity-80" : "opacity-0",
        )}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-linear-to-b from-jumpa-scan/75 via-jumpa-scan/45 to-jumpa-scan/85"
      />
      {glow ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 animate-fade bg-[image:var(--gradient-jumpa-scan-glow)]"
        />
      ) : null}

      <div className="flex min-h-0 flex-1 animate-fade flex-col items-center pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.5rem))]">
        <span className="min-h-4 flex-[139]" />
        <Viewfinder ref={viewfinderRef} />
        <p className="mt-8 text-center text-base leading-5 text-jumpa-white/90">
          {CAPTION[phase]}
        </p>

        {/* Keeps its space where there is no torch, so the viewfinder never moves. */}
        <button
          type="button"
          onClick={torch.toggle}
          disabled={!torch.available}
          aria-hidden={!torch.available}
          className={cn(
            "tap mt-8 flex flex-col items-center gap-3 transition-opacity duration-300 active:scale-95",
            torch.available ? "opacity-100" : "opacity-0",
          )}
        >
          <span
            className={cn(
              "flex size-13 items-center justify-center rounded-full transition-colors duration-300",
              torch.on
                ? "bg-jumpa-alt-375 text-jumpa-plum-950"
                : "bg-jumpa-white/14 text-jumpa-white",
            )}
          >
            <FlashlightIcon className="size-6.5" />
          </span>
          <span className="text-sm leading-4.5 text-jumpa-white/75">
            {torch.on ? "Tap to turn light off" : "Tap to turn light on"}
          </span>
        </button>

        <div
          className={cn(
            "mt-5 transition-transform duration-500 ease-jumpa",
            // Slides up into the torch's space once we know there is none.
            phase !== "starting" && !torch.available ? "-translate-y-24" : "",
          )}
        >
          <ScanBalance />
        </div>
        <span className="min-h-4 flex-[36]" />

        <div className="flex w-full items-start justify-between px-12">
          <DiscAction
            icon={<QrTilesIcon className="size-4" />}
            label="My QR"
            onClick={onMyQr}
          />
          <DiscAction
            icon={<AlbumIcon className="size-6.5" />}
            label="Album"
            onClick={() => albumRef.current?.click()}
          />
          <input
            ref={albumRef}
            type="file"
            accept="image/*"
            onChange={readAlbumPhoto}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>
      </div>

      {outcome?.kind === "recipient" ? (
        <ConfirmRecipientSheet
          state={outcome.state}
          onClose={clear}
          onScanAgain={clear}
          onContinue={(verified) => {
            saveQrPrefill(verified);
            router.push("/send/jumpa");
          }}
        />
      ) : null}
      {outcome?.kind === "accounts" ? (
        <AccountsFoundSheet
          accountNumber={outcome.accountNumber}
          accounts={outcome.accounts}
          onClose={clear}
          onContinue={payAccount}
        />
      ) : null}
    </>
  );
}
