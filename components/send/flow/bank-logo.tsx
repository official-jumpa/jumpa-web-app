import Image from "next/image";
import { BankIcon } from "@/components/ui/icons/bank";
import { bankBrand } from "@/lib/bank-logos";
import { cn } from "@/lib/cn";

const SIZE = { sm: "size-7.75", md: "size-10" } as const;

/** Round bank mark; a plain bank glyph when we hold no logo for it. */
export function BankLogo({
  name,
  size = "sm",
}: {
  name: string;
  size?: keyof typeof SIZE;
}) {
  const brand = bankBrand(name);

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full",
        brand
          ? "bg-jumpa-white"
          : "bg-jumpa-lavender-80 text-jumpa-primary-850",
        SIZE[size],
      )}
    >
      {brand ? (
        // Under 4 KB each, so served as they are rather than through the optimiser.
        <Image
          src={brand.logo}
          alt=""
          width={40}
          height={40}
          unoptimized
          className={
            brand.fit === "cover"
              ? "size-full object-cover"
              : "size-5/6 object-contain"
          }
        />
      ) : (
        <BankIcon className="size-1/2" />
      )}
    </span>
  );
}
