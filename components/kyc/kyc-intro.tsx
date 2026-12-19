import Image from "next/image";
import type { ComponentType, SVGProps } from "react";
import { Button } from "@/components/ui/button";
import { CircleUserIcon } from "@/components/ui/icons/circle-user";
import { GlobeIcon } from "@/components/ui/icons/globe";
import { SwitchHorizontalIcon } from "@/components/ui/icons/switch-horizontal";
import { KYC_BENEFITS } from "@/lib/kyc";

const ICONS: Record<string, ComponentType<SVGProps<SVGSVGElement>>> = {
  limits: GlobeIcon,
  accounts: SwitchHorizontalIcon,
  compliance: CircleUserIcon,
  quick: GlobeIcon,
  secure: CircleUserIcon,
  protected: SwitchHorizontalIcon,
};

/** What verification unlocks, and the way in. */
export function KycIntro({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex flex-1 flex-col">
      <Image
        src="/images/kyc/verified.webp"
        alt=""
        width={400}
        height={400}
        priority
        className="mx-auto mt-7 size-32 object-contain"
      />

      <h1 className="mt-5 text-center text-[25px] leading-[30px] font-bold tracking-[-0.025em] text-jumpa-neutral-900">
        Verify your identity
      </h1>
      <p className="mx-auto mt-1.5 max-w-[310px] text-center text-sm leading-5 text-jumpa-grey-500">
        A quick verification keeps your account secure and unlocks full access to all our features
      </p>

      <ul className="mt-8 flex flex-col">
        {KYC_BENEFITS.map((benefit, index) => {
          const Icon = ICONS[benefit.id] ?? GlobeIcon;
          return (
            <li
              key={benefit.id}
              className={`flex items-start gap-3.25 ${
                index === 0 ? "pb-3.75" : index === KYC_BENEFITS.length - 1 ? "pt-3.75" : "py-3.75"
              } ${
                index < KYC_BENEFITS.length - 1
                  ? "border-b border-[#f1eef7]"
                  : ""
              }`}
            >
              <Icon
                aria-hidden="true"
                className="mt-0.5 size-6 shrink-0 text-jumpa-primary-600"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm leading-4.75 font-semibold text-jumpa-neutral-900">
                  {benefit.title}
                </span>
                <span className="text-[12.5px] leading-4.5 text-jumpa-grey-500">
                  {benefit.description}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-auto pt-8">
        <Button
          variant="gradient"
          onClick={onStart}
          className="h-12.5 w-full cursor-pointer text-[15px]"
        >
          Start verification
        </Button>
      </div>
    </div>
  );
}
