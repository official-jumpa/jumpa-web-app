"use client";

import type { ComponentType, SVGProps } from "react";
import { useEffect } from "react";
import { useTranslations } from "@/components/i18n/locale-provider";
import { CameraIcon } from "@/components/ui/icons/camera";
import { FileIcon } from "@/components/ui/icons/file";
import { ImageIcon } from "@/components/ui/icons/image";
import { CHAT_TEXT } from "@/lib/i18n/chat";

/** Which hidden input the chosen row opens. */
export type AttachmentSource = "image" | "file" | "camera";

/** A row a screen adds under the three file sources, e.g. sharing a transaction. */
export interface AttachmentExtra {
  id: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  onPick: () => void;
}

/** Titles come from the dictionary, keyed by `id`. */
const OPTIONS: {
  id: AttachmentSource;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { id: "camera", Icon: CameraIcon },
  { id: "image", Icon: ImageIcon },
  { id: "file", Icon: FileIcon },
];

/**
 * What the composer's + opens. A small menu anchored above the button rather
 * than a bottom sheet — picking a file is a minor action and should not take
 * the screen. The scrim is invisible: it only exists to catch the next tap.
 */
export function AttachmentMenu({
  onPick,
  onClose,
  extras = [],
}: {
  onPick: (source: AttachmentSource) => void;
  onClose: () => void;
  extras?: AttachmentExtra[];
}) {
  const t = useTranslations(CHAT_TEXT).attachments;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <button
        type="button"
        aria-label={t.closeMenu}
        onClick={onClose}
        className="fixed inset-0 z-40 cursor-default"
      />

      <div
        // bottom-full: sits on the button, so it never covers the transcript.
        className="absolute bottom-full left-0 z-50 mb-2 w-44 origin-bottom-left animate-pop-in rounded-dock bg-jumpa-white p-1.5 shadow-jumpa-elevated ring-1 ring-jumpa-neutral-90"
      >
        <ul className="flex flex-col">
          {OPTIONS.map(({ id, Icon }) => (
            <li key={id}>
              <MenuRow
                Icon={Icon}
                title={t.sources[id]}
                onClick={() => onPick(id)}
              />
            </li>
          ))}
          {extras.map((extra) => (
            <li key={extra.id}>
              <MenuRow
                Icon={extra.Icon}
                title={extra.title}
                onClick={() => {
                  onClose();
                  extra.onPick();
                }}
              />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function MenuRow({
  Icon,
  title,
  onClick,
}: {
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex w-full items-center gap-2.5 rounded-surface px-2 py-2 text-left active:scale-[0.98] hover:bg-jumpa-neutral-50"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-jumpa-neutral-50">
        <Icon className="size-4.5 text-jumpa-primary-600" />
      </span>
      <span className="text-sm font-medium text-jumpa-black">{title}</span>
    </button>
  );
}
