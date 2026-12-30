import { type ReactNode, useId } from "react";
import { FieldBox, fieldSurface } from "@/components/send/flow/field-box";
import { ChevronDownIcon } from "@/components/ui/icons/chevron-down";
import { cn } from "@/lib/cn";

/** A field that opens a sheet to choose from: asset, bank, network. */
export function PickerField({
  label,
  icon,
  value,
  placeholder,
  error,
  onOpen,
}: {
  label: string;
  icon?: ReactNode;
  value: string;
  placeholder: string;
  error?: string;
  onOpen: () => void;
}) {
  const id = useId();

  return (
    <FieldBox label={label} htmlFor={id} error={error}>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-invalid={error ? true : undefined}
        onClick={onOpen}
        className={cn(
          fieldSurface(Boolean(error)),
          "tap gap-1.5 pr-4 active:scale-[0.99]",
          value && icon ? "pl-4.5" : "pl-6",
        )}
      >
        {value ? icon : null}
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-left text-base leading-5 font-medium tracking-jumpa-snug",
            value ? "text-jumpa-primary-850" : "text-jumpa-primary-850/45",
          )}
        >
          {value || placeholder}
        </span>
        <ChevronDownIcon className="size-6 shrink-0 text-jumpa-primary-850" />
      </button>
    </FieldBox>
  );
}
