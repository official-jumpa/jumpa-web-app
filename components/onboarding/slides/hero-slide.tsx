import Image from "next/image";
import { DesignLayer } from "../design-layer";
import { SlideFrame, SlideHeading } from "../slide-frame";

export function HeroSlide({ index }: { index: number }) {
  return (
    <SlideFrame
      index={index}
      className="bg-[image:linear-gradient(to_bottom,#456fad_50%,#ae97c6_50%)]"
      stageArt={
        <>
          <div className="pointer-events-none absolute inset-y-0 left-[calc(50%+42.48px)] aspect-[1312/1703] -translate-x-1/2 [mask-image:linear-gradient(to_bottom,transparent,#000_28px,#000_calc(100%-28px),transparent)]">
            <Image
              src="/images/onboarding/hero-sky.webp"
              alt=""
              fill
              priority
              sizes="700px"
              className="object-cover"
            />
          </div>

          {/* Subtle top scrim so white subtitle over bright clouds stays crisp and readable */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(22,42,78,0.56)_0%,rgba(22,42,78,0.28)_32%,rgba(22,42,78,0)_56%)]"
          />

          <DesignLayer>
            <div className="absolute top-[477px] left-[54px] flex min-h-[64px] w-[282px] flex-col justify-center rounded-2xl bg-jumpa-white py-2 pr-3.5 pl-2 shadow-[0_12px_30px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.08)]">
              <div className="flex items-center gap-2.5">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-[10px] bg-[linear-gradient(136.09deg,var(--color-jumpa-alt-200)_6.23%,var(--color-jumpa-alt-400)_103.18%)]">
                  <div className="relative h-3.5 w-[30px]">
                    <Image
                      src="/logo/mark/purple.png"
                      alt=""
                      fill
                      className="object-contain"
                      sizes="30px"
                    />
                  </div>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs leading-[14px] font-semibold text-jumpa-black">
                      Jumpa
                    </p>
                    <span className="text-[10px] leading-3 text-jumpa-neutral-400">
                      now
                    </span>
                  </div>
                  <p className="text-[11px] leading-[14px] font-normal text-[#393939]">
                    Swap completed. Open Jumpa to view your balance.
                  </p>
                </div>
              </div>
            </div>
          </DesignLayer>
        </>
      }
    >
      <div className="pt-[84px]">
        <SlideHeading supporting="Just say what you need — Jumpa handles the rest.">
          <span className="text-[64px] leading-[60px] text-jumpa-alt-400">
            Chat,
          </span>
          <span className="text-[64px] leading-[60px]"> Don&apos;t Tap</span>
        </SlideHeading>
      </div>
    </SlideFrame>
  );
}
