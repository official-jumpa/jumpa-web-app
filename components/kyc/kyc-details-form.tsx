"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RefreshIcon } from "@/components/ui/icons/refresh";
import type { IKycSubmittedDetails } from "@/models/KYCSchema";

function isAtLeast18(dob: string): boolean {
  if (!dob) return false;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return false;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age >= 18;
}

const LABEL_CLS =
  "pl-1 text-xs leading-4 font-medium text-jumpa-grey-500";

const PILL_BASE =
  "flex h-12.5 w-full items-center gap-2.5 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 shadow-[0_1px_2px_rgba(23,12,46,0.03)] transition-[border-color,background-color,box-shadow] duration-150 focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white focus-within:shadow-[0_0_0_3px_rgba(143,18,255,0.10)]";

const PILL_ERR =
  "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]";

const INPUT_CLS =
  "min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400";

export function KycDetailsForm({
  initialDetails,
  onSaved,
}: {
  initialDetails?: IKycSubmittedDetails | null;
  onSaved: (details: IKycSubmittedDetails) => void;
}) {
  const [firstName, setFirstName] = useState(initialDetails?.firstName || "");
  const [lastName, setLastName] = useState(initialDetails?.lastName || "");
  const [dob, setDob] = useState(initialDetails?.dateOfBirth || "");
  const [street, setStreet] = useState(initialDetails?.address?.street || "");
  const [city, setCity] = useState(initialDetails?.address?.city || "");
  const [stateRegion, setStateRegion] = useState(
    initialDetails?.address?.state || "",
  );
  const [postalCode, setPostalCode] = useState(
    initialDetails?.address?.postalCode || "",
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const errs: Record<string, string> = {};
    if (!firstName.trim()) errs.firstName = "Enter your first name";
    if (!lastName.trim()) errs.lastName = "Enter your last name";
    if (!dob) errs.dob = "Enter your date of birth";
    else if (!isAtLeast18(dob)) errs.dob = "You must be at least 18 years old";
    if (!street.trim()) errs.street = "Enter your street address";
    if (!city.trim()) errs.city = "Enter your city";
    if (!stateRegion.trim()) errs.stateRegion = "Enter your state";
    if (!postalCode.trim()) errs.postalCode = "Enter your postal or ZIP code";

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setSaving(true);

    try {
      const res = await fetch("/api/v1/kyc", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          dateOfBirth: dob,
          street: street.trim(),
          city: city.trim(),
          state: stateRegion.trim(),
          postalCode: postalCode.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(
          (data.error || "Could not save personal details").replace(/\.+$/, ""),
        );
        setSaving(false);
        return;
      }

      onSaved({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dateOfBirth: dob,
        address: {
          street: street.trim(),
          city: city.trim(),
          state: stateRegion.trim(),
          postalCode: postalCode.trim(),
        },
      });
    } catch {
      setSubmitError("Connection error. Check your internet and try again");
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-5 flex flex-1 flex-col gap-3.5"
    >
      <div>
        <h1 className="text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900">
          Personal details
        </h1>
        <p className="mt-1.5 text-sm leading-5 text-jumpa-grey-500">
          Enter your details exactly as they appear on your government ID
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLS}>First name</span>
          <span className={`${PILL_BASE} ${errors.firstName ? PILL_ERR : ""}`}>
            <input
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => {
                setFirstName(e.target.value);
                if (errors.firstName) setErrors((p) => ({ ...p, firstName: "" }));
              }}
              placeholder="John"
              className={INPUT_CLS}
            />
          </span>
          {errors.firstName && (
            <span className="pl-1 text-xs font-medium text-jumpa-danger">
              {errors.firstName}
            </span>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLS}>Last name</span>
          <span className={`${PILL_BASE} ${errors.lastName ? PILL_ERR : ""}`}>
            <input
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => {
                setLastName(e.target.value);
                if (errors.lastName) setErrors((p) => ({ ...p, lastName: "" }));
              }}
              placeholder="Doe"
              className={INPUT_CLS}
            />
          </span>
          {errors.lastName && (
            <span className="pl-1 text-xs font-medium text-jumpa-danger">
              {errors.lastName}
            </span>
          )}
        </label>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={LABEL_CLS}>Date of birth</span>
        <span className={`${PILL_BASE} ${errors.dob ? PILL_ERR : ""}`}>
          <input
            type="date"
            autoComplete="bday"
            value={dob}
            onChange={(e) => {
              setDob(e.target.value);
              if (errors.dob) setErrors((p) => ({ ...p, dob: "" }));
            }}
            className={INPUT_CLS}
          />
        </span>
        {errors.dob && (
          <span className="pl-1 text-xs font-medium text-jumpa-danger">
            {errors.dob}
          </span>
        )}
      </label>

      <div className="mt-1 flex items-center gap-2.5">
        <span className="text-xs leading-4 font-semibold text-jumpa-grey-500">
          Residential address
        </span>
        <span className="h-px flex-1 bg-[#f1eef7]" />
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={LABEL_CLS}>Street address</span>
        <span className={`${PILL_BASE} ${errors.street ? PILL_ERR : ""}`}>
          <input
            type="text"
            autoComplete="street-address"
            value={street}
            onChange={(e) => {
              setStreet(e.target.value);
              if (errors.street) setErrors((p) => ({ ...p, street: "" }));
            }}
            placeholder="14 Admiralty Way, Lekki Phase 1"
            className={INPUT_CLS}
          />
        </span>
        {errors.street && (
          <span className="pl-1 text-xs font-medium text-jumpa-danger">
            {errors.street}
          </span>
        )}
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLS}>City</span>
          <span className={`${PILL_BASE} ${errors.city ? PILL_ERR : ""}`}>
            <input
              type="text"
              autoComplete="address-level2"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                if (errors.city) setErrors((p) => ({ ...p, city: "" }));
              }}
              placeholder="Lagos"
              className={INPUT_CLS}
            />
          </span>
          {errors.city && (
            <span className="pl-1 text-xs font-medium text-jumpa-danger">
              {errors.city}
            </span>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLS}>State</span>
          <span className={`${PILL_BASE} ${errors.stateRegion ? PILL_ERR : ""}`}>
            <input
              type="text"
              autoComplete="address-level1"
              value={stateRegion}
              onChange={(e) => {
                setStateRegion(e.target.value);
                if (errors.stateRegion) {
                  setErrors((p) => ({ ...p, stateRegion: "" }));
                }
              }}
              placeholder="Lagos"
              className={INPUT_CLS}
            />
          </span>
          {errors.stateRegion && (
            <span className="pl-1 text-xs font-medium text-jumpa-danger">
              {errors.stateRegion}
            </span>
          )}
        </label>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className={LABEL_CLS}>Postal / ZIP code</span>
        <span className={`${PILL_BASE} ${errors.postalCode ? PILL_ERR : ""}`}>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            value={postalCode}
            onChange={(e) => {
              setPostalCode(e.target.value);
              if (errors.postalCode) {
                setErrors((p) => ({ ...p, postalCode: "" }));
              }
            }}
            placeholder="106104"
            className={INPUT_CLS}
          />
        </span>
        {errors.postalCode && (
          <span className="pl-1 text-xs font-medium text-jumpa-danger">
            {errors.postalCode}
          </span>
        )}
      </label>

      {submitError && (
        <p role="alert" className="pl-1 text-xs font-medium text-jumpa-danger">
          {submitError}
        </p>
      )}

      <div className="mt-auto pt-6">
        <Button
          type="submit"
          variant="gradient"
          disabled={saving}
          className="h-12.5 w-full cursor-pointer text-[15px] disabled:opacity-50"
        >
          {saving ? (
            <span className="flex items-center gap-2">
              <RefreshIcon aria-hidden="true" className="size-4 animate-spin" />
              Saving…
            </span>
          ) : (
            "Save & continue"
          )}
        </Button>
      </div>
    </form>
  );
}
