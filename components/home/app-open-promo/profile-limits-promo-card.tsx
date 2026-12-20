import Image from "next/image";
import {
  PROMO_ART,
  PromoArtboard,
  PromoCta,
  PromoGlow,
  PromoHaze,
  PromoShapes,
  PromoUsdCoin,
} from "@/components/home/app-open-promo/promo-card-parts";

/** Variant B: prompts registered users to update their profile to unlock limits up to $5,000. */
export function ProfileLimitsPromoCard({ onStart }: { onStart: () => void }) {
  return (
    <PromoArtboard background="bg-linear-to-b from-jumpa-primary-600 to-jumpa-primary-30 to-[44%]">
      <PromoHaze />
      <PromoGlow className="top-42 left-38 size-108" />
      <PromoGlow className="top-228 -left-4 size-40" />

      {/* Subtle rising chart backdrop */}
      <Image
        src={`${PROMO_ART}/savings-popup-chart.webp`}
        alt=""
        width={2172}
        height={724}
        className="pointer-events-none absolute top-132 -left-54 h-78.75 w-236.25 max-w-none object-cover opacity-80 mix-blend-screen"
      />

      {/* Display headline */}
      <span className="pointer-events-none absolute top-14 left-10 flex h-34 w-162 items-center justify-center">
        <span className="rotate-[-0.22deg] -skew-x-6 scale-y-99 text-center text-u-13/13.5 font-bold -tracking-u-0.75 text-jumpa-white">
          Unlock Higher
          <span className="block text-jumpa-primary-100">
            Transaction Limits
          </span>
        </span>
      </span>

      {/* Center hero: $5,000 limit card + transparent USD coin badge */}
      <div className="pointer-events-none absolute top-61 left-16 flex h-88 w-150 flex-col items-center justify-center rounded-u-16 border border-jumpa-white/60 bg-jumpa-white/90 px-10 shadow-[0_14px_28px_rgba(91,33,182,0.18)] backdrop-blur-md">
        <span className="rounded-pill bg-jumpa-primary-600/12 px-8 py-2 text-u-7.5/9 font-semibold tracking-wide text-jumpa-primary-600 uppercase">
          Up to
        </span>
        <span className="mt-3 text-u-28/30 font-extrabold -tracking-u-1 text-jumpa-primary-975">
          $5,000
        </span>
        {/* Tier progress bar */}
        <div className="mt-8 h-4 w-full overflow-hidden rounded-pill bg-jumpa-primary-100">
          <div className="h-full w-4/5 rounded-pill bg-linear-to-r from-jumpa-primary-600 to-jumpa-primary-400" />
        </div>
      </div>

      <PromoUsdCoin className="top-51 left-135 size-34 rotate-[10deg] drop-shadow-[0_6px_12px_rgba(91,33,182,0.3)]" />

      {/* Body copy */}
      <p className="absolute top-163 left-18 flex h-34 w-146 flex-col justify-center text-center text-u-10/13 font-medium tracking-jumpa-snug text-jumpa-primary-975">
        <span>
          Update your profile details to unlock higher transaction limits up to{" "}
          <span className="font-bold text-jumpa-primary-600">$5,000 daily</span>
          .
        </span>
      </p>

      {/* Primary CTA -> /profile?view=edit */}
      <PromoCta href="/profile?view=edit" onClick={onStart}>
        Update Profile
      </PromoCta>

      <PromoShapes className="top-210 left-119 h-99 w-107" />
    </PromoArtboard>
  );
}
