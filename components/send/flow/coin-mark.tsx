import Image from "next/image";
import { cn } from "@/lib/cn";

const SIZE = {
  /** In a form field. */
  sm: { px: 29, box: "size-7.25" },
  /** In a sheet row. */
  md: { px: 31, box: "size-7.75" },
} as const;

/** Round mark of a coin, currency or network. */
export function CoinMark({
  src,
  size = "md",
  eager = false,
}: {
  src: string;
  size?: keyof typeof SIZE;
  /** On screen from the first paint. */
  eager?: boolean;
}) {
  const { px, box } = SIZE[size];

  return (
    <Image
      src={src}
      alt=""
      width={px}
      height={px}
      loading={eager ? "eager" : "lazy"}
      className={cn("shrink-0 rounded-full object-cover", box)}
    />
  );
}
