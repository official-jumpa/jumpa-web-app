"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons/check";
import { IdCardIcon } from "@/components/ui/icons/id-card";
import { RefreshIcon } from "@/components/ui/icons/refresh";
import { JumpaLoader } from "@/components/ui/jumpa-loader";
import type { KycDocument } from "@/lib/kyc";

function formatDocNumber(val: string, docId: KycDocument["id"]): string {
  if (docId === "nin") {
    const digits = val.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return val.replace(/\s+/g, "").toUpperCase().slice(0, 20);
}

/** Resizes large camera images to JPEG <= 2.5MB before upload. */
async function normalizeImageFile(file: File): Promise<File> {
  const isStandard =
    (file.type === "image/jpeg" || file.type === "image/png") &&
    file.size <= 2.5 * 1024 * 1024;
  if (isStandard) return file;

  try {
    return await new Promise<File>((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const maxDim = 1920;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            const cleanName = `${file.name.replace(/\.[^/.]+$/, "")}.jpeg`;
            resolve(
              new File([blob], cleanName, {
                type: "image/jpeg",
                lastModified: Date.now(),
              }),
            );
          },
          "image/jpeg",
          0.88,
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  } catch {
    return file;
  }
}

function CloudUploadIcon() {
  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      aria-hidden="true"
      className="h-7 w-8 text-jumpa-grey-500"
    >
      <path
        d="M9.5 18H7.2C4.33 18 2 15.76 2 13C2 10.46 3.96 8.37 6.5 8.05C7.3 4.58 10.4 2 14.1 2C18.4 2 21.9 5.42 21.98 9.7C24.28 10.22 26 12.24 26 14.65C26 17.5 23.68 18 21.2 18H18.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 21V11.5M14 11.5L10.75 14.75M14 11.5L17.25 14.75"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ImageSmallIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="size-4 text-jumpa-neutral-900"
    >
      <rect
        x="2.5"
        y="4"
        width="15"
        height="12.5"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="7" cy="8.5" r="1.25" fill="currentColor" />
      <path
        d="M3.5 14.5L7.5 11L10.5 13.5L13.5 10.5L16.5 13.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function KycDocumentStep({
  document,
  initialIdNumber,
  initialFrontUrl,
  initialBackUrl,
  initialDocMediaId,
  onChangeDocument,
  onDone,
}: {
  document: KycDocument;
  initialIdNumber?: string;
  initialFrontUrl?: string | null;
  initialBackUrl?: string | null;
  initialDocMediaId?: string | null;
  onChangeDocument: () => void;
  onDone: (result: {
    idNumber: string;
    docMediaId: string | null;
    frontUrl: string | null;
    backUrl: string | null;
  }) => void;
}) {
  const [idNumber, setIdNumber] = useState(() =>
    formatDocNumber(initialIdNumber || "", document.id),
  );
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(
    initialFrontUrl || null,
  );
  const [backPreview, setBackPreview] = useState<string | null>(
    initialBackUrl || null,
  );
  const [frontUploadedUrl, setFrontUploadedUrl] = useState<string | null>(
    initialFrontUrl || null,
  );
  const [backUploadedUrl, setBackUploadedUrl] = useState<string | null>(
    initialBackUrl || null,
  );
  const [docMediaId, setDocMediaId] = useState<string | null>(
    initialDocMediaId || null,
  );

  const [errors, setErrors] = useState<{
    idNumber?: string;
    photos?: string;
    frontMissing?: boolean;
    backMissing?: boolean;
  }>({});
  const [uploading, setUploading] = useState(false);

  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setIdNumber(formatDocNumber(initialIdNumber || "", document.id));
  }, [initialIdNumber, document.id]);

  useEffect(() => {
    setFrontPreview(initialFrontUrl || null);
    setFrontUploadedUrl(initialFrontUrl || null);
    setFrontFile(null);
  }, [initialFrontUrl, document.id]);

  useEffect(() => {
    setBackPreview(initialBackUrl || null);
    setBackUploadedUrl(initialBackUrl || null);
    setBackFile(null);
  }, [initialBackUrl, document.id]);

  useEffect(() => {
    setDocMediaId(initialDocMediaId || null);
  }, [initialDocMediaId, document.id]);

  const rawId = idNumber.replace(/\s+/g, "").trim();
  const isNin = document.id === "nin";
  const isIdValid = isNin ? rawId.length === 11 : rawId.length >= 5;

  const handleFilePick = (side: "front" | "back", file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    if (side === "front") {
      setFrontFile(file);
      setFrontPreview(url);
      setFrontUploadedUrl(null);
      if (!isNin) setDocMediaId(null);
    } else {
      setBackFile(file);
      setBackPreview(url);
      setBackUploadedUrl(null);
    }
    setErrors((prev) => ({
      ...prev,
      photos: undefined,
      frontMissing: side === "front" ? false : prev.frontMissing,
      backMissing: side === "back" ? false : prev.backMissing,
    }));
  };

  const uploadSingleSide = async (
    file: File,
    side: "document_front" | "document_back",
  ): Promise<{ mediaId: string | null; photoUrl: string | null }> => {
    const normalized = await normalizeImageFile(file);
    const fd = new FormData();
    fd.append("file", normalized);
    fd.append("type", side);
    fd.append("idType", document.id);
    fd.append("idNumber", rawId);

    const res = await fetch("/api/v1/kyc/upload", {
      method: "POST",
      body: fd,
    });
    const data = (await res.json().catch(() => ({}))) as {
      mediaId?: string | null;
      photoUrl?: string | null;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || "Could not upload document photo");
    }
    return {
      mediaId: data.mediaId ?? null,
      photoUrl: data.photoUrl ?? null,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;

    const nextErrors: typeof errors = {};
    if (!isIdValid) {
      nextErrors.idNumber = isNin
        ? "Enter your 11-digit NIN"
        : "Enter a valid document number";
    }

    const frontMissing = !frontPreview;
    const backMissing = document.needsBack && !backPreview;
    if (frontMissing && backMissing) {
      nextErrors.photos = "Add photos of the front and back of your document";
      nextErrors.frontMissing = true;
      nextErrors.backMissing = true;
    } else if (frontMissing) {
      nextErrors.photos = document.needsBack
        ? "Add a photo of the front of your document"
        : "Add a photo of your passport photo page";
      nextErrors.frontMissing = true;
    } else if (backMissing) {
      nextErrors.photos = "Add a photo of the back of your document";
      nextErrors.backMissing = true;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setUploading(true);

    try {
      let nextDocMediaId = docMediaId;
      let nextFrontUrl = frontUploadedUrl ?? frontPreview;
      let nextBackUrl = backUploadedUrl ?? backPreview;

      // Upload front if newly picked (or not yet stored on server)
      if (frontFile) {
        const frontRes = await uploadSingleSide(frontFile, "document_front");
        if (frontRes.mediaId) nextDocMediaId = frontRes.mediaId;
        if (frontRes.photoUrl) nextFrontUrl = frontRes.photoUrl;
        setDocMediaId(nextDocMediaId);
        setFrontUploadedUrl(nextFrontUrl);
        setFrontFile(null);
      }

      // Upload back if required and newly picked (stored in Vercy/DB only, never sent to Toden)
      if (document.needsBack && backFile) {
        const backRes = await uploadSingleSide(backFile, "document_back");
        if (backRes.photoUrl) nextBackUrl = backRes.photoUrl;
        setBackUploadedUrl(nextBackUrl);
        setBackFile(null);
      }

      onDone({
        idNumber: rawId,
        docMediaId: nextDocMediaId,
        frontUrl: nextFrontUrl,
        backUrl: nextBackUrl,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not upload document photos. Try again";
      setErrors({ photos: msg.replace(/\.+$/, "") });
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="mt-5 flex flex-1 flex-col gap-4"
      >
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <h1 className="text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900">
              Provide your {document.shortLabel}
            </h1>
            <button
              type="button"
              onClick={onChangeDocument}
              className="shrink-0 cursor-pointer text-xs font-semibold text-jumpa-primary-600"
            >
              Change ID
            </button>
          </div>
          <p className="mt-1.5 text-sm leading-5 text-jumpa-grey-500">
            Enter your {document.shortLabel} number and upload clear photos of
            your document
          </p>
        </div>

        {/* ID Number Input (no counter, inline error directly below) */}
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col gap-1.5">
            <span className="pl-1 text-xs leading-4 font-medium text-jumpa-grey-500">
              {document.label} number
            </span>
            <span
              className={`flex h-12.5 w-full items-center gap-2.5 rounded-pill border px-4 shadow-[0_1px_2px_rgba(23,12,46,0.03)] transition-[border-color,background-color,box-shadow] duration-150 ${
                errors.idNumber
                  ? "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]"
                  : "border-[#ebe4f7] bg-[#faf8ff] focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white focus-within:shadow-[0_0_0_3px_rgba(143,18,255,0.10)]"
              }`}
            >
              <IdCardIcon
                className={`size-4.5 shrink-0 ${
                  errors.idNumber
                    ? "text-jumpa-danger"
                    : "text-jumpa-grey-500"
                }`}
              />
              <input
                type="text"
                inputMode={isNin ? "numeric" : "text"}
                value={idNumber}
                onChange={(e) => {
                  setIdNumber(formatDocNumber(e.target.value, document.id));
                  if (errors.idNumber) {
                    setErrors((p) => ({ ...p, idNumber: undefined }));
                  }
                }}
                placeholder={document.placeholder}
                className="min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400"
              />
            </span>
          </label>
          {errors.idNumber && (
            <p
              role="alert"
              className="pl-1 text-xs leading-4 font-medium text-jumpa-danger"
            >
              {errors.idNumber}
            </p>
          )}
        </div>

        {/* Document Upload Boxes — viewfinder corner brackets + tactile white Upload file button */}
        <div className="mt-1 flex flex-col gap-3.5">
          <input
            ref={frontInputRef}
            type="file"
            accept="image/jpeg,image/png,image/jpg,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFilePick("front", e.target.files?.[0])}
          />
          <input
            ref={backInputRef}
            type="file"
            accept="image/jpeg,image/png,image/jpg,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFilePick("back", e.target.files?.[0])}
          />

          {/* Front Upload Box */}
          <div className="relative p-1.25">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 right-0 h-9 w-11 rounded-tr-[16px] border-t-[1.5px] border-r-[1.5px] ${
                !frontPreview && errors.frontMissing
                  ? "border-jumpa-danger/45"
                  : "border-[#c8b6ee]"
              }`}
            />
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute bottom-0 left-0 h-9 w-11 rounded-bl-[16px] border-b-[1.5px] border-l-[1.5px] ${
                !frontPreview && errors.frontMissing
                  ? "border-jumpa-danger/45"
                  : "border-[#c8b6ee]"
              }`}
            />
            <button
              type="button"
              onClick={() => frontInputRef.current?.click()}
              disabled={uploading}
              className={`relative flex w-full cursor-pointer flex-col items-center justify-center gap-2.5 overflow-hidden rounded-[14px] text-center transition-[border-color,background-color,transform] active:scale-[0.99] ${
                frontPreview
                  ? "h-[152px] border border-[#e2d9f3] bg-[#161122] p-0"
                  : errors.frontMissing
                    ? "min-h-[144px] border-[1.5px] border-dashed border-jumpa-danger bg-[#fffafa] px-4 py-4.5"
                    : "min-h-[144px] border-[1.5px] border-dashed border-[#cfc2ec] bg-[#f8f5ff] px-4 py-4.5 hover:border-jumpa-primary-600 hover:bg-[#f4eeff]"
              }`}
            >
              {frontPreview ? (
                <>
                  {/* biome-ignore lint/performance/noImgElement: blob or storage URL preview */}
                  <img
                    src={frontPreview}
                    alt="Front of document"
                    className="size-full object-cover"
                  />
                  <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#170c2e]/72 px-2.25 py-0.75 text-[11px] font-semibold text-white backdrop-blur-sm">
                    <CheckIcon className="size-3 text-[#4ade80]" />
                    <span>{document.needsBack ? "Front" : "Photo page"}</span>
                  </span>
                  <span className="absolute right-2.5 bottom-2.5 inline-flex items-center rounded-full bg-white/94 px-3 py-1.25 text-[11.5px] font-semibold text-jumpa-neutral-900 shadow-sm backdrop-blur-sm">
                    Retake
                  </span>
                </>
              ) : (
                <>
                  <CloudUploadIcon />
                  <span className="text-[13px] leading-4.5 text-jumpa-grey-500">
                    {document.needsBack
                      ? `Upload front of your ${document.shortLabel}`
                      : "Upload your passport photo page"}
                  </span>
                  <span className="inline-flex h-9.5 items-center justify-center gap-1.75 rounded-[10px] border border-black/[0.06] bg-jumpa-white px-4.5 text-[13px] font-semibold text-jumpa-neutral-900 shadow-[0_2px_8px_rgba(23,12,46,0.07)]">
                    <ImageSmallIcon />
                    <span>Upload file</span>
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Back Upload Box (NIN & Driver's license) */}
          {document.needsBack && (
            <div className="relative p-1.25">
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 right-0 h-9 w-11 rounded-tr-[16px] border-t-[1.5px] border-r-[1.5px] ${
                  !backPreview && errors.backMissing
                    ? "border-jumpa-danger/45"
                    : "border-[#c8b6ee]"
                }`}
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute bottom-0 left-0 h-9 w-11 rounded-bl-[16px] border-b-[1.5px] border-l-[1.5px] ${
                  !backPreview && errors.backMissing
                    ? "border-jumpa-danger/45"
                    : "border-[#c8b6ee]"
                }`}
              />
              <button
                type="button"
                onClick={() => backInputRef.current?.click()}
                disabled={uploading}
                className={`relative flex w-full cursor-pointer flex-col items-center justify-center gap-2.5 overflow-hidden rounded-[14px] text-center transition-[border-color,background-color,transform] active:scale-[0.99] ${
                  backPreview
                    ? "h-[152px] border border-[#e2d9f3] bg-[#161122] p-0"
                    : errors.backMissing
                      ? "min-h-[144px] border-[1.5px] border-dashed border-jumpa-danger bg-[#fffafa] px-4 py-4.5"
                      : "min-h-[144px] border-[1.5px] border-dashed border-[#cfc2ec] bg-[#f8f5ff] px-4 py-4.5 hover:border-jumpa-primary-600 hover:bg-[#f4eeff]"
                }`}
              >
                {backPreview ? (
                  <>
                    {/* biome-ignore lint/performance/noImgElement: blob or storage URL preview */}
                    <img
                      src={backPreview}
                      alt="Back of document"
                      className="size-full object-cover"
                    />
                    <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#170c2e]/72 px-2.25 py-0.75 text-[11px] font-semibold text-white backdrop-blur-sm">
                      <CheckIcon className="size-3 text-[#4ade80]" />
                      <span>Back</span>
                    </span>
                    <span className="absolute right-2.5 bottom-2.5 inline-flex items-center rounded-full bg-white/94 px-3 py-1.25 text-[11.5px] font-semibold text-jumpa-neutral-900 shadow-sm backdrop-blur-sm">
                      Retake
                    </span>
                  </>
                ) : (
                  <>
                    <CloudUploadIcon />
                    <span className="text-[13px] leading-4.5 text-jumpa-grey-500">
                      Upload back of your {document.shortLabel}
                    </span>
                    <span className="inline-flex h-9.5 items-center justify-center gap-1.75 rounded-[10px] border border-black/[0.06] bg-jumpa-white px-4.5 text-[13px] font-semibold text-jumpa-neutral-900 shadow-[0_2px_8px_rgba(23,12,46,0.07)]">
                      <ImageSmallIcon />
                      <span>Upload file</span>
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {errors.photos ? (
            <p
              role="alert"
              className="pl-1 text-xs leading-4 font-medium text-jumpa-danger"
            >
              {errors.photos}
            </p>
          ) : (
            <p className="pl-0.5 text-xs leading-4.25 text-jumpa-grey-500">
              Make sure all 4 corners and details are clearly readable
            </p>
          )}
        </div>

        <div className="mt-auto pt-6">
          <Button
            type="submit"
            variant="gradient"
            disabled={uploading}
            className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
          >
            {uploading ? (
              <span className="flex items-center gap-2">
                <RefreshIcon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
                Uploading…
              </span>
            ) : (
              "Save & continue"
            )}
          </Button>
        </div>
      </form>

      {uploading && (
        <div className="fixed inset-0 z-50 mx-auto flex max-w-app animate-fade flex-col items-center justify-center bg-jumpa-white/90 px-4.5 backdrop-blur-sm">
          <JumpaLoader label="Uploading document" className="size-28" />
          <p className="mt-4 animate-pulse text-sm font-semibold text-jumpa-neutral-900">
            Uploading document…
          </p>
          <span className="mt-1 text-xs text-jumpa-grey-500">
            Please wait a moment
          </span>
        </div>
      )}
    </>
  );
}
