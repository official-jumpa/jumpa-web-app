"use client";

import { type ReactNode, useId, useState } from "react";
import { FieldBox, fieldSurface } from "@/components/send/flow/field-box";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

const PASTE_TONE = {
  lime: "font-medium text-jumpa-alt-375",
  white: "font-semibold text-jumpa-white",
} as const;

/** Typed field with a Paste button: an account number or a wallet address. */
export function PasteField({
  label,
  value,
  onChange,
  placeholder,
  error,
  hint,
  inputMode,
  maxLength,
  restText,
  tone = "lime",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  error?: string;
  hint?: ReactNode;
  inputMode?: "numeric" | "text";
  maxLength?: number;
  /** How the value reads while it isn't being edited, e.g. a shortened address. */
  restText?: (value: string) => string;
  /** Paste label: lime on the bank form, white on the crypto one. */
  tone?: keyof typeof PASTE_TONE;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) onChange(text.trim());
    } catch {
      toast.error(
        "Couldn't paste",
        "Press and hold the field to paste instead.",
      );
    }
  };

  return (
    <FieldBox label={label} htmlFor={id} error={error} hint={hint}>
      <div
        className={cn(
          fieldSurface(Boolean(error)),
          "gap-3 pr-3 pl-6 focus-within:inset-ring-jumpa-primary-600",
        )}
      >
        <input
          id={id}
          value={restText && !editing ? restText(value) : value}
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          maxLength={maxLength}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          className="min-w-0 flex-1 bg-transparent text-base leading-5 font-medium tracking-jumpa-snug text-jumpa-primary-850 outline-none placeholder:text-jumpa-primary-850/45"
        />
        <button
          type="button"
          onClick={paste}
          className={cn(
            "tap flex h-8 w-17 shrink-0 items-center justify-center rounded-pill bg-[image:var(--gradient-jumpa-send)] text-xs leading-4 active:scale-95",
            PASTE_TONE[tone],
          )}
        >
          Paste
        </button>
      </div>
    </FieldBox>
  );
}
