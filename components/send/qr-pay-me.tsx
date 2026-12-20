"use client";

import Image from "next/image";
import Link from "next/link";
import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import { CountryFlag } from "@/components/ui/country-flag";
import { CircleDollarIcon } from "@/components/ui/icons/circle-dollar";
import { CloseIcon } from "@/components/ui/icons/close";
import { DownloadLineIcon } from "@/components/ui/icons/download-line";
import { QrCodeAltIcon } from "@/components/ui/icons/qr-code-alt";
import { VerifiedFilledIcon } from "@/components/ui/icons/verified-filled";
import { getCountryFlagCode } from "@/lib/countries";
import { JUMPA_SEND_ASSETS } from "@/lib/jumpa-send";
import {
  buildJumpaPayQr,
  formatJumpaHandle,
  QR_PAY_CURRENCIES,
  type QrPayCurrency,
} from "@/lib/qr-pay";

/**
 * "Pay Me" view: purple gradient backdrop with a white QR card displaying the
 * user's name, country flag, @tag.jumpa handle, centered Jumpa logo QR,
 * Set Amount sheet, and Save QR PNG download.
 */
export function QrPayMe({ onSwitchToScan }: { onSwitchToScan: () => void }) {
  const auth = useAuthContext();
  const { profile } = useUserProfile();
  const user = auth?.user;

  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<QrPayCurrency>("NGN");
  const [amountSheetOpen, setAmountSheetOpen] = useState(false);
  const [draftAmount, setDraftAmount] = useState("");
  const [draftCurrency, setDraftCurrency] = useState<QrPayCurrency>("NGN");
  const [savedNotice, setSavedNotice] = useState(false);

  const qrWrapRef = useRef<HTMLDivElement>(null);

  const rawTag = profile?.jumpaTag || user?.jumpaTag || "";
  const handle = formatJumpaHandle(rawTag);
  const displayName = (
    profile?.name ||
    user?.name ||
    profile?.nickname ||
    user?.nickname ||
    (user?.email ? user.email.split("@")[0] : "JUMPA USER")
  ).toUpperCase();
  const flagCode = getCountryFlagCode(profile?.country || user?.country);
  const currencyIcon = (code: QrPayCurrency) =>
    JUMPA_SEND_ASSETS.find((a) => a.code === code)?.icon ?? null;

  const qrValue = rawTag
    ? buildJumpaPayQr({
        tag: rawTag,
        amount: amount || undefined,
        currency: amount ? currency : undefined,
      })
    : "";

  const openAmountSheet = () => {
    setDraftAmount(amount);
    setDraftCurrency(currency);
    setAmountSheetOpen(true);
  };

  const applyAmount = () => {
    const clean = draftAmount.replace(/[^0-9.]/g, "");
    setAmount(clean && Number(clean) > 0 ? clean : "");
    setCurrency(draftCurrency);
    setAmountSheetOpen(false);
  };

  const handleSaveQr = () => {
    const qrCanvas = qrWrapRef.current?.querySelector("canvas");
    if (!qrCanvas) return;

    // Compose a clean white PNG card with name, @handle, and QR code
    const out = document.createElement("canvas");
    const w = 720;
    const h = 900;
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "#6B677A";
    ctx.font = "600 24px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(displayName, w / 2, 86);

    ctx.fillStyle = "#140B29";
    ctx.font = "700 40px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(handle, w / 2, 148);

    const qrSize = 500;
    ctx.drawImage(qrCanvas, (w - qrSize) / 2, 200, qrSize, qrSize);

    ctx.fillStyle = "#6B677A";
    ctx.font = "500 24px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(
      amount
        ? `Scan to pay ${currency} ${Number(amount).toLocaleString("en-US")} on Jumpa`
        : "Scan to pay me on Jumpa",
      w / 2,
      780,
    );

    const link = document.createElement("a");
    link.download = `${rawTag || "jumpa"}-qr.png`;
    link.href = out.toDataURL("image/png");
    link.click();

    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-between pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      {/* Main white QR Card — centered vertically between top bar and bottom Scan button */}
      <div className="my-auto w-full rounded-[28px] bg-jumpa-white px-6 pt-6 pb-5 shadow-[0_20px_50px_rgba(32,5,74,0.28)]">
        {/* Name + Flag row */}
        <div className="relative flex items-center justify-center">
          <span className="max-w-[75%] truncate text-xs font-medium tracking-[0.06em] text-[#6B677A] uppercase">
            {displayName}
          </span>
          {flagCode ? (
            <span className="absolute right-0">
              <CountryFlag code={flagCode} className="size-6" />
            </span>
          ) : null}
        </div>

        {rawTag ? (
          <>
            <p className="mt-2 text-center text-[24px] leading-8 font-bold tracking-[-0.02em] text-[#140B29]">
              {handle}
            </p>

            {amount ? (
              <div className="mt-2 flex justify-center">
                <span className="inline-flex items-center gap-1.5 rounded-pill bg-jumpa-primary-50 px-3 py-1 text-xs font-semibold text-jumpa-primary-600">
                  {currencyIcon(currency) ? (
                    <Image
                      src={currencyIcon(currency)!}
                      alt=""
                      width={16}
                      height={16}
                      unoptimized
                      className="size-4 rounded-full object-cover"
                    />
                  ) : null}
                  {currency} {Number(amount).toLocaleString("en-US")}
                </span>
              </div>
            ) : null}

            {/* QR Code with centered Jumpa logo */}
            <div
              ref={qrWrapRef}
              className="mt-5 flex items-center justify-center"
            >
              <QRCodeCanvas
                value={qrValue}
                size={250}
                level="H"
                fgColor="#18082B"
                bgColor="#FFFFFF"
                imageSettings={{
                  src: "/logo/mark/purple.png",
                  width: 52,
                  height: 25,
                  excavate: true,
                }}
              />
            </div>

            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs font-medium text-[#7C788B]">
              {savedNotice ? (
                <>
                  <VerifiedFilledIcon className="size-3.5 text-[#15803D]" />
                  QR saved to your device
                </>
              ) : (
                "Scan to pay me on Jumpa"
              )}
            </p>

            <div className="mt-5 border-t border-[#efecf6] pt-4">
              <div className="grid grid-cols-2 divide-x divide-[#efecf6]">
                <button
                  type="button"
                  onClick={openAmountSheet}
                  className="tap flex items-center justify-center gap-2 py-1 text-sm font-semibold text-[#140B29] active:opacity-70"
                >
                  <CircleDollarIcon className="size-4.5 text-jumpa-primary-600" />
                  {amount ? "Edit Amount" : "Set Amount"}
                </button>
                <button
                  type="button"
                  onClick={handleSaveQr}
                  className="tap flex items-center justify-center gap-2 py-1 text-sm font-semibold text-[#140B29] active:opacity-70"
                >
                  <DownloadLineIcon className="size-4.5 text-jumpa-primary-600" />
                  Save QR
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="py-10 text-center">
            <p className="text-base font-semibold text-[#140B29]">
              Set your Jumpa Tag first
            </p>
            <p className="mt-1.5 text-xs leading-5 text-[#6B677A]">
              You need a Jumpa Tag (like @alex.jumpa) to generate your personal
              Pay Me QR code.
            </p>
            <Link
              href="/profile"
              className="tap mt-5 inline-flex h-11 items-center justify-center rounded-pill bg-jumpa-primary-600 px-6 text-sm font-semibold text-jumpa-alt-400"
            >
              Set Jumpa Tag
            </Link>
          </div>
        )}
      </div>

      {/* Bottom Scan button */}
      <button
        type="button"
        onClick={onSwitchToScan}
        className="tap mt-7 flex flex-col items-center gap-2 text-jumpa-white active:scale-95"
      >
        <span className="flex size-13 items-center justify-center rounded-full bg-white/18 backdrop-blur-sm">
          <QrCodeAltIcon className="size-6" />
        </span>
        <span className="text-xs font-medium text-white/90">Scan</span>
      </button>

      {/* Set Amount bottom sheet */}
      {amountSheetOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Set payment amount"
          className="fixed inset-0 z-50 mx-auto flex max-w-app items-end justify-center bg-black/50"
        >
          <div className="w-full rounded-t-[28px] bg-jumpa-white px-5.5 pt-5 pb-[calc(env(safe-area-inset-bottom)+24px)] shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#140B29]">Set Amount</h3>
              <button
                type="button"
                onClick={() => setAmountSheetOpen(false)}
                aria-label="Close"
                className="tap flex size-9 items-center justify-center rounded-full bg-[#f4f1fa] text-jumpa-ink"
              >
                <CloseIcon className="size-4" />
              </button>
            </div>

            <div className="mt-4 flex gap-2">
              {QR_PAY_CURRENCIES.map((cur) => {
                const icon = currencyIcon(cur);
                return (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setDraftCurrency(cur)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-pill py-2 text-xs font-semibold transition-colors ${
                      draftCurrency === cur
                        ? "bg-jumpa-primary-600 text-jumpa-white"
                        : "bg-[#f4f1fa] text-jumpa-grey-500"
                    }`}
                  >
                    {icon ? (
                      <Image
                        src={icon}
                        alt=""
                        width={16}
                        height={16}
                        unoptimized
                        className="size-4 rounded-full object-cover"
                      />
                    ) : null}
                    {cur}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex h-13 items-center gap-2 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 focus-within:border-jumpa-primary-600">
              {currencyIcon(draftCurrency) ? (
                <Image
                  src={currencyIcon(draftCurrency)!}
                  alt=""
                  width={20}
                  height={20}
                  unoptimized
                  className="size-5 shrink-0 rounded-full object-cover"
                />
              ) : null}
              <span className="text-sm font-semibold text-jumpa-grey-500">
                {draftCurrency}
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={draftAmount}
                onChange={(e) =>
                  setDraftAmount(e.target.value.replace(/[^0-9.]/g, ""))
                }
                placeholder="0.00"
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-base font-semibold text-jumpa-neutral-900 outline-none placeholder:text-jumpa-neutral-400"
              />
            </div>

            <div className="mt-5 flex gap-2.5">
              {amount ? (
                <button
                  type="button"
                  onClick={() => {
                    setAmount("");
                    setDraftAmount("");
                    setAmountSheetOpen(false);
                  }}
                  className="tap flex h-12 flex-1 items-center justify-center rounded-pill bg-[#f4f1fa] text-sm font-semibold text-jumpa-ink"
                >
                  Clear
                </button>
              ) : null}
              <button
                type="button"
                onClick={applyAmount}
                className="tap flex h-12 flex-1 items-center justify-center rounded-pill bg-jumpa-primary-600 text-sm font-semibold text-jumpa-alt-400"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
