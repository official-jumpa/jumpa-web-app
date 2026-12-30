import { useId } from "react";
import { FieldBox, fieldSurface } from "@/components/send/flow/field-box";
import { cn } from "@/lib/cn";

/** Tag that tells an exchange whose deposit it is; only some networks carry one. */
export function MemoField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();

  return (
    <FieldBox
      label="Tag/Memo (Required for exchanges, optional for personal)"
      htmlFor={id}
    >
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Add a memo"
        autoComplete="off"
        className={cn(
          fieldSurface(false),
          "px-6 text-base leading-5 font-medium tracking-jumpa-snug text-jumpa-primary-850 outline-none placeholder:text-jumpa-primary-850/45 focus:inset-ring-jumpa-primary-600",
        )}
      />
    </FieldBox>
  );
}
