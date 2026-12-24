import Image from "next/image";
import type { CSSProperties } from "react";
import type { CardArt } from "@/components/landing/card-art";
import { revealStep } from "@/components/landing/reveal";
import { SLIDE_IMAGE } from "@/components/landing/slide-image";
import { cn } from "@/lib/cn";

const share = (part: number, whole: number) => `${(part / whole) * 100}%`;

/**
 * A card illustration drawn from its moving parts. Fills the box `className`
 * gives it, and plays when the `.scene` around it comes into view. Each part's
 * outer box carries the idle loop and the inner one the entrance, so both can
 * run without fighting over a property. `depth` is how far the part leans
 * towards the pointer (`pointer-depth.ts`).
 */
export function LayeredArt({
  art,
  mobile = false,
  className,
}: {
  art: CardArt;
  /** Drawn for the 402 frame's carousels rather than the 1440 board. */
  mobile?: boolean;
  className: string;
}) {
  const [width, height] = art.canvas;
  return (
    <div aria-hidden="true" className={cn("absolute", className)}>
      {art.layers.map((layer) => {
        const [x, y, w, h] = layer.box;
        const drawn = (w / width) * art.width;
        return (
          <span
            key={`${layer.file ?? "ball"}-${x}-${y}`}
            style={
              {
                left: share(x, width),
                top: share(y, height),
                width: share(w, width),
                height: share(h, height),
                ...layer.vars,
              } as CSSProperties
            }
            className={cn("absolute", layer.idle)}
          >
            <span
              style={
                {
                  ...revealStep(layer.step ?? 0),
                  "--depth": layer.depth,
                } as CSSProperties
              }
              className={cn(
                "relative block size-full",
                layer.enter,
                layer.depth !== undefined && "depth",
                !layer.file && "rounded-full bg-jumpa-logo",
              )}
            >
              {layer.file && (
                <Image
                  src={`/images/landing/art/${layer.file}.webp`}
                  width={Math.round(w)}
                  height={Math.round(h)}
                  sizes={
                    mobile
                      ? `(min-width: 768px) 1px, ${Math.ceil(drawn / 4.02)}vw`
                      : `(min-width: 1440px) ${Math.ceil(drawn)}px, ${Math.ceil(drawn / 14.4)}vw`
                  }
                  alt=""
                  draggable={false}
                  {...(mobile ? SLIDE_IMAGE : {})}
                  className="size-full max-w-none"
                />
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
}
