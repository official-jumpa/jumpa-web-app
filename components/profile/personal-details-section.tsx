"use client";

import type { InputHTMLAttributes } from "react";
import {
  PERSONAL_DETAIL_FIELDS,
  type PersonalDetailField,
  type PersonalDetailValues,
} from "@/lib/kyc";

export const PERSONAL_DETAIL_LABELS: Record<PersonalDetailField, string> = {
  firstName: "First name",
  lastName: "Last name",
  dateOfBirth: "Date of birth",
  street: "Street address",
  city: "City",
  state: "State",
  postalCode: "Postal / ZIP code",
};

const FIELD_META: Record<
  PersonalDetailField,
  {
    type?: string;
    placeholder?: string;
    autoComplete?: string;
    inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  }
> = {
  firstName: { type: "text", placeholder: "John", autoComplete: "given-name" },
  lastName: { type: "text", placeholder: "Doe", autoComplete: "family-name" },
  dateOfBirth: { type: "date", autoComplete: "bday" },
  street: {
    type: "text",
    placeholder: "14 Admiralty Way, Lekki Phase 1",
    autoComplete: "street-address",
  },
  city: { type: "text", placeholder: "Lagos", autoComplete: "address-level2" },
  state: { type: "text", placeholder: "Lagos", autoComplete: "address-level1" },
  postalCode: {
    type: "text",
    placeholder: "106104",
    autoComplete: "postal-code",
    inputMode: "numeric",
  },
};

/** Exact visual tokens from KycDetailsForm so Edit Profile and KYC feel identical. */
const LABEL_CLS =
  "pl-1 text-xs leading-4 font-medium text-jumpa-grey-500";

const PILL_BASE =
  "flex h-12.5 w-full items-center gap-2.5 rounded-pill border border-[#ebe4f7] bg-[#faf8ff] px-4 shadow-[0_1px_2px_rgba(23,12,46,0.03)] transition-[border-color,background-color,box-shadow] duration-150";

const PILL_EDITABLE =
  "focus-within:border-jumpa-primary-600 focus-within:bg-jumpa-white focus-within:shadow-[0_0_0_3px_rgba(143,18,255,0.10)]";

const PILL_ERR =
  "border-jumpa-danger bg-jumpa-white focus-within:border-jumpa-danger focus-within:shadow-[0_0_0_3px_rgba(220,38,38,0.10)]";

const INPUT_CLS =
  "min-w-0 flex-1 bg-transparent text-[15px] leading-5 font-medium text-jumpa-neutral-900 outline-none placeholder:font-normal placeholder:text-jumpa-neutral-400 read-only:text-jumpa-neutral-425";

/**
 * Personal details on Edit Profile. Mirrors KycDetailsForm in layout, font,
 * and pill radius; fields already verified against the user's ID render
 * read-only with a "Verified" tag. Controlled by EditProfile.
 */
export function PersonalDetailsSection({
  values,
  editable,
  errors,
  disabled,
  onChange,
}: {
  values: PersonalDetailValues;
  editable: PersonalDetailField[];
  errors: Partial<Record<PersonalDetailField, string>>;
  disabled: boolean;
  onChange: (field: PersonalDetailField, value: string) => void;
}) {
  // Nothing left to fill: the section has done its job.
  if (editable.length === 0) return null;

  const isEditable = (field: PersonalDetailField) => editable.includes(field);
  const hasLocked = PERSONAL_DETAIL_FIELDS.some((field) => !isEditable(field));

  const renderField = (field: PersonalDetailField) => {
    const locked = !isEditable(field);
    const meta = FIELD_META[field];
    const id = `personal-${field}`;
    const error = errors[field];

    return (
      <label key={field} htmlFor={id} className="flex flex-col gap-1.5">
        <span className={LABEL_CLS}>{PERSONAL_DETAIL_LABELS[field]}</span>
        <span
          className={`${PILL_BASE} ${
            error ? PILL_ERR : locked ? "" : PILL_EDITABLE
          }`}
        >
          <input
            id={id}
            type={meta.type ?? "text"}
            inputMode={meta.inputMode}
            autoComplete={meta.autoComplete}
            placeholder={locked ? undefined : meta.placeholder}
            value={values[field]}
            readOnly={locked}
            disabled={disabled}
            onChange={(event) => onChange(field, event.target.value)}
            aria-invalid={Boolean(error)}
            className={INPUT_CLS}
          />
          {locked ? (
            <span className="shrink-0 text-xs leading-none font-medium text-jumpa-primary-600">
              Verified
            </span>
          ) : null}
        </span>
        {error ? (
          <span className="pl-1 text-xs font-medium text-jumpa-danger">
            {error}
          </span>
        ) : null}
      </label>
    );
  };

  return (
    <section
      className="mt-5 flex flex-col gap-3.5"
      aria-label="Personal details"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2.5">
          <span className="pl-1 text-xs leading-4 font-semibold text-jumpa-grey-500">
            Personal details
          </span>
          <span className="h-px flex-1 bg-[#f1eef7]" />
        </div>
        <p className="pl-1 text-xs leading-4 text-jumpa-neutral-425">
          {hasLocked
            ? "Verified ID details are locked. Complete the rest to raise your limits."
            : "Enter your details exactly as they appear on your government ID."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {renderField("firstName")}
        {renderField("lastName")}
      </div>

      {renderField("dateOfBirth")}

      <div className="mt-1 flex items-center gap-2.5">
        <span className="pl-1 text-xs leading-4 font-semibold text-jumpa-grey-500">
          Residential address
        </span>
        <span className="h-px flex-1 bg-[#f1eef7]" />
      </div>

      {renderField("street")}

      <div className="grid grid-cols-2 gap-3">
        {renderField("city")}
        {renderField("state")}
      </div>

      {renderField("postalCode")}
    </section>
  );
}
