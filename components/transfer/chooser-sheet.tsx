"use client";

import type { ComponentType, SVGProps } from "react";
import { OptionRow } from "@/components/transfer/option-row";
import { SheetPortal } from "@/components/ui/sheet-portal";

export type ChooserOption = {
  id: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  caption: string;
  href: string;
  soon?: boolean;
};

/**
 * The one chooser shape behind Send and Add money, in the sheet and on the
 * standalone screen. A tap on a row goes straight to its destination.
 */
export function ChooserList({
  options,
  onNavigate,
}: {
  options: ChooserOption[];
  /** Takes over the links, for a host that keeps its own navigation stack. */
  onNavigate?: (href: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-6 rounded-surface bg-jumpa-neutral-50 px-5 py-4">
      {options.map(({ id, href, ...option }) => (
        <li key={id}>
          <OptionRow
            {...option}
            chevron
            {...(onNavigate ? { onClick: () => onNavigate(href) } : { href })}
          />
        </li>
      ))}
    </ul>
  );
}

/** Bottom sheet with a centred title over a {@link ChooserList}. */
export function ChooserSheet({
  title,
  options,
  onClose,
  onNavigate,
}: {
  title: string;
  options: ChooserOption[];
  onClose: () => void;
  onNavigate?: (href: string) => void;
}) {
  return (
    <SheetPortal onClose={onClose} look="chooser">
      <h2 className="text-center text-lg leading-normal font-medium text-jumpa-black">
        {title}
      </h2>
      <div className="mt-3">
        <ChooserList options={options} onNavigate={onNavigate} />
      </div>
    </SheetPortal>
  );
}
