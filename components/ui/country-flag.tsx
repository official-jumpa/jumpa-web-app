import Image from "next/image";
import { cn } from "@/lib/cn";
import { COUNTRY_FLAGS } from "@/lib/flags";

/** Round flag for an ISO country code; `className` sets the size. Nothing when we hold no flag for it. */
export function CountryFlag({
  code,
  className,
}: {
  code: string;
  className: string;
}) {
  const src = COUNTRY_FLAGS[code];
  if (!src) return null;

  // Served as is, and eagerly: a sub-1 KB vector is slower through the optimiser.
  return (
    <Image
      src={src}
      alt=""
      width={28}
      height={28}
      unoptimized
      loading="eager"
      className={cn("shrink-0 rounded-full", className)}
    />
  );
}
