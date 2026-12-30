import type { ReactNode } from "react";
import { FieldError } from "@/components/ui/field-error";
import { cn } from "@/lib/cn";

/** Fill, border and height every field on the send forms shares. */
export const fieldSurface = (invalid: boolean) =>
  cn(
    "flex h-14 w-full items-center rounded-pill bg-jumpa-lavender-75 inset-ring transition-shadow duration-200",
    invalid ? "inset-ring-jumpa-danger" : "inset-ring-jumpa-lavender-175",
  );

/** Label above a field, with whatever went wrong below it. */
export function FieldBox({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  /** One line under the field, e.g. the account name. Sits in the gap below, so nothing moves. */
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <label
        htmlFor={htmlFor}
        className="mb-1.5 text-xs leading-4 font-medium tracking-jumpa-snug text-jumpa-plum-950"
      >
        {label}
      </label>
      {children}
      {error ? (
        <div className="mt-1.5 px-1">
          <FieldError>{error}</FieldError>
        </div>
      ) : hint ? (
        <div className="mt-1.5 -mb-5.5 h-4 px-1">{hint}</div>
      ) : null}
    </div>
  );
}
