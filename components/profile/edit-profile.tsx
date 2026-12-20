"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAuthContext } from "@/components/auth/AuthGuard";
import { ProfilePhotoSheet } from "@/components/profile/profile-photo-sheet";
import {
  PERSONAL_DETAIL_LABELS,
  PersonalDetailsSection,
} from "@/components/profile/personal-details-section";
import { SettingsGearLink } from "@/components/profile/settings-gear-link";
import { useUserProfile } from "@/components/profile/user-profile-provider";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Button } from "@/components/ui/button";
import { CountryFlag } from "@/components/ui/country-flag";
import { FieldError } from "@/components/ui/field-error";
import { CameraIcon } from "@/components/ui/icons/camera";
import { CircleInformationIcon } from "@/components/ui/icons/circle-information";
import { getCountryFlagCode } from "@/lib/countries";
import { profileHref } from "@/lib/profile";
import type {
  PersonalDetailField,
  PersonalDetailValues,
} from "@/lib/kyc";
import { AVATAR_ACCEPT, avatarProblem } from "@/lib/profile-photo";
import { ACCOUNT } from "@/lib/wallet";

const NICKNAME_MAX = 30;

const LABEL_CLS = "pl-1 text-xs leading-4 font-medium text-jumpa-grey-500";

const PILL_BASE =
  "flex h-12.5 w-full items-center justify-between gap-2.5 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 shadow-[0_1px_2px_rgba(23,12,46,0.03)] transition-[border-color,background-color,box-shadow] duration-150";

const PILL_EDITABLE =
  "focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white focus-within:shadow-[0_0_0_3px_rgba(143,18,255,0.10)]";

const PILL_ERR =
  "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]";

const INPUT_CLS =
  "h-full min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400";

function nicknameProblem(value: string, had: boolean): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return had ? "Enter a nickname." : undefined;
  if (trimmed.length > NICKNAME_MAX) {
    return `Keep it to ${NICKNAME_MAX} characters.`;
  }
  return undefined;
}

function isAtLeast18(dob: string): boolean {
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age >= 18;
}

/** One labelled row; the box is whatever control the field needs. */
function ProfileField({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={LABEL_CLS}>
          {label}
        </label>
      ) : (
        <span className={LABEL_CLS}>{label}</span>
      )}
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

/** Edit Profile. The name is the verified legal name, so it is shown, not edited. */
export function EditProfile({
  name,
  nickname: savedNickname,
  country: savedCountry,
  image: savedImage,
  personalDetails,
  editablePersonalFields,
}: {
  name: string | null;
  nickname: string | null;
  country: string | null;
  image: string | null;
  personalDetails: PersonalDetailValues;
  editablePersonalFields: PersonalDetailField[];
}) {
  const router = useRouter();
  const auth = useAuthContext();
  const { updateProfile, refreshProfile } = useUserProfile();
  const galleryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const [nickname, setNickname] = useState(savedNickname ?? "");
  const [personalDraft, setPersonalDraft] =
    useState<PersonalDetailValues>(personalDetails);
  const [personalErrors, setPersonalErrors] = useState<
    Partial<Record<PersonalDetailField, string>>
  >({});
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [photoSheet, setPhotoSheet] = useState(false);
  // Removal waits for Save, like a new photo does.
  const [removing, setRemoving] = useState(false);
  const [errors, setErrors] = useState<{
    nickname?: string;
    photo?: string;
    save?: string;
  }>({});
  const [pending, setPending] = useState(false);

  // The preview URL is ours to free, whether it is replaced or the screen closes.
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );

  const nicknameError = nicknameProblem(nickname, Boolean(savedNickname));
  const nicknameChanged = nickname.trim() !== (savedNickname ?? "");
  const personalChanged = editablePersonalFields.some(
    (field) => personalDraft[field].trim() !== personalDetails[field].trim(),
  );

  const onPhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = avatarProblem(file);
    setErrors((prev) => ({
      ...prev,
      photo: problem ?? undefined,
      save: undefined,
    }));
    if (problem) return;
    setRemoving(false);
    setPhoto({ file, url: URL.createObjectURL(file) });
  };

  const choose = (input: React.RefObject<HTMLInputElement | null>) => {
    setPhotoSheet(false);
    input.current?.click();
  };

  const removePhoto = () => {
    setPhotoSheet(false);
    setPhoto(null);
    setRemoving(Boolean(savedImage));
    setErrors((prev) => ({ ...prev, photo: undefined, save: undefined }));
  };

  const onSave = async () => {
    if (nicknameError) {
      setErrors((prev) => ({ ...prev, nickname: nicknameError }));
      document.getElementById("nickname")?.focus();
      return;
    }

    if (personalChanged) {
      const nextPersonalErrors: Partial<Record<PersonalDetailField, string>> =
        {};
      for (const field of editablePersonalFields) {
        if (!personalDraft[field].trim()) {
          nextPersonalErrors[field] =
            `Enter your ${PERSONAL_DETAIL_LABELS[field].toLowerCase()}`;
        }
      }
      if (
        editablePersonalFields.includes("dateOfBirth") &&
        personalDraft.dateOfBirth &&
        !isAtLeast18(personalDraft.dateOfBirth)
      ) {
        nextPersonalErrors.dateOfBirth = "You must be at least 18 years old";
      }
      if (Object.keys(nextPersonalErrors).length > 0) {
        setPersonalErrors(nextPersonalErrors);
        const firstBad = editablePersonalFields.find(
          (f) => nextPersonalErrors[f],
        );
        if (firstBad) document.getElementById(`personal-${firstBad}`)?.focus();
        return;
      }
    }

    if (!photo && !removing && !nicknameChanged && !personalChanged) {
      router.replace(profileHref());
      return;
    }

    setPending(true);
    setErrors({});
    setPersonalErrors({});
    try {
      if (photo) {
        const body = new FormData();
        body.append("file", photo.file);
        const res = await fetch("/api/v1/user/avatar", {
          method: "POST",
          body,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok)
          throw new Error(json.error || "Could not save that photo.");
        auth?.updateUser?.({ image: json.image });
      } else if (removing) {
        const res = await fetch("/api/v1/user/avatar", { method: "DELETE" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok)
          throw new Error(json.error || "Could not remove your photo.");
        auth?.updateUser?.({ image: null });
      }

      if (personalChanged) {
        const body: Partial<PersonalDetailValues> = {};
        for (const field of editablePersonalFields) {
          body[field] = personalDraft[field].trim();
        }
        const res = await fetch("/api/v1/kyc", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            (json.error || "Could not save your personal details").replace(
              /\.+$/,
              "",
            ),
          );
        }
      }

      const updates: { nickname?: string } = {};
      if (nicknameChanged) updates.nickname = nickname.trim();
      if (Object.keys(updates).length > 0) await updateProfile(updates);
      else await refreshProfile();

      router.replace(profileHref());
      router.refresh();
    } catch (err) {
      setPending(false);
      setErrors({
        save:
          err instanceof Error ? err.message : "Could not save your profile.",
      });
    }
  };

  const openPicker = () => setPhotoSheet(true);
  const shownImage = removing ? null : savedImage;
  const countryFlagCode = getCountryFlagCode(savedCountry);

  return (
    <div className="flex min-h-dvh flex-col px-4.5 pt-[calc(env(safe-area-inset-top)+21px)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <ScreenHeader
        back={profileHref()}
        title="Edit Profile"
        titleStyle="lg"
        titleWeight="medium"
        action={<SettingsGearLink />}
      />

      <input
        ref={galleryInput}
        type="file"
        accept={AVATAR_ACCEPT}
        onChange={onPhoto}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="user"
        onChange={onPhoto}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className="mt-5.25 flex flex-col items-center">
        <span className="relative size-26">
          {photo ? (
            // biome-ignore lint/performance/noImgElement: a local preview cannot go through the optimiser
            <img
              src={photo.url}
              alt=""
              className="size-26 rounded-full object-cover"
            />
          ) : (
            <Image
              src={shownImage || ACCOUNT.avatar}
              alt=""
              width={208}
              height={208}
              priority
              unoptimized
              className="size-26 rounded-full object-cover"
            />
          )}
          <button
            type="button"
            aria-label="Change photo"
            onClick={openPicker}
            disabled={pending}
            className="absolute top-17.5 left-17.5 flex size-8.5 items-center justify-center rounded-full border-3 border-jumpa-white bg-jumpa-primary-600 tap active:scale-95"
          >
            <CameraIcon className="size-4.75 text-jumpa-white" />
          </button>
        </span>
        <button
          type="button"
          onClick={openPicker}
          disabled={pending}
          className="mt-2.5 text-base leading-none font-medium text-jumpa-primary-600 tap"
        >
          Change photo
        </button>
        {errors.photo ? (
          <div className="mt-2">
            <FieldError>{errors.photo}</FieldError>
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-col gap-3.5">
        <ProfileField label="Display name">
          <div className={PILL_BASE}>
            <span className="truncate text-[15px] leading-5 font-medium text-jumpa-neutral-900">
              {name || "Not set"}
            </span>
          </div>
        </ProfileField>

        <ProfileField
          label="Nickname"
          htmlFor="nickname"
          error={errors.nickname}
        >
          <div
            className={`${PILL_BASE} ${
              errors.nickname ? PILL_ERR : PILL_EDITABLE
            }`}
          >
            <input
              id="nickname"
              value={nickname}
              onChange={(event) => {
                setNickname(event.target.value);
                setErrors((prev) => ({
                  ...prev,
                  nickname: undefined,
                  save: undefined,
                }));
              }}
              maxLength={NICKNAME_MAX + 10}
              placeholder="Add a nickname"
              autoComplete="nickname"
              aria-invalid={Boolean(errors.nickname)}
              className={INPUT_CLS}
            />
            {nickname.trim() && !nicknameError ? (
              <span className="shrink-0 text-xs leading-none font-medium text-jumpa-primary-600">
                Available
              </span>
            ) : null}
          </div>
        </ProfileField>

        <ProfileField label="Country">
          <div className={PILL_BASE}>
            <span className="flex min-w-0 items-center gap-2.5">
              {countryFlagCode ? (
                <CountryFlag code={countryFlagCode} className="size-5.5" />
              ) : null}
              <span className="truncate text-[15px] leading-5 font-medium text-jumpa-neutral-900">
                {savedCountry || "Not set"}
              </span>
            </span>
          </div>
        </ProfileField>
      </div>

      <PersonalDetailsSection
        values={personalDraft}
        editable={editablePersonalFields}
        errors={personalErrors}
        disabled={pending}
        onChange={(field, value) => {
          setPersonalDraft((prev) => ({ ...prev, [field]: value }));
          setPersonalErrors((prev) => ({ ...prev, [field]: undefined }));
          setErrors((prev) => ({ ...prev, save: undefined }));
        }}
      />

      <div className="mt-auto flex flex-col gap-3 pt-6">
        {editablePersonalFields.length > 0 ? (
          <div className="flex items-start gap-2 rounded-2xl border border-[#ebe4f7] bg-[#faf8ff] px-3.5 py-2.5 text-xs leading-4.5 text-jumpa-grey-500">
            <CircleInformationIcon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-jumpa-primary-600"
            />
            <span>
              Once saved, your personal details cannot be edited again. If you need to change them later, contact our support team
            </span>
          </div>
        ) : null}
        <FieldError>{errors.save}</FieldError>
        <Button
          variant="brandAccent"
          size="lg"
          onClick={onSave}
          disabled={pending}
        >
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>

      {photoSheet ? (
        <ProfilePhotoSheet
          canRemove={Boolean(photo || shownImage)}
          onCamera={() => choose(cameraInput)}
          onGallery={() => choose(galleryInput)}
          onRemove={removePhoto}
          onClose={() => setPhotoSheet(false)}
        />
      ) : null}
    </div>
  );
}
