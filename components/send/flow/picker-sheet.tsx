import type { ReactNode } from "react";
import { SheetHeading } from "@/components/send/flow/sheet-heading";
import { SheetPortal } from "@/components/ui/sheet-portal";

/** A titled sheet of rows to pick from, with an optional search that stays put as they scroll. */
export function PickerSheet({
  title,
  search,
  tall = false,
  onClose,
  children,
}: {
  title: string;
  search?: {
    value: string;
    placeholder: string;
    onChange: (value: string) => void;
  };
  /** Holds one height while a long list is searched, instead of shrinking with it. */
  tall?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <SheetPortal
      look="list"
      onClose={onClose}
      className={tall ? "h-145.5" : undefined}
    >
      <div className="sticky top-8.5 z-10 -mx-6.25 bg-jumpa-white px-6.25 pb-4">
        <SheetHeading title={title} onClose={onClose} />
        {search ? (
          <input
            type="search"
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
            placeholder={search.placeholder}
            aria-label={search.placeholder}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="mt-5.5 h-12 w-full appearance-none rounded-key bg-jumpa-lavender-75 px-6.75 text-base leading-5 text-jumpa-primary-850 outline-none placeholder:text-sm placeholder:tracking-jumpa-snug placeholder:text-jumpa-primary-850/45 focus-visible:inset-ring focus-visible:inset-ring-jumpa-primary-600 [&::-webkit-search-cancel-button]:hidden"
          />
        ) : null}
      </div>
      {children}
    </SheetPortal>
  );
}
