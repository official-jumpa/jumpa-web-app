import Image from "next/image";

/** Santa hat perched on the top-left of the 40px header avatar, clear of the verified tick. */
export function SantaHat() {
  return (
    <Image
      src="/images/festive/santa-hat.svg"
      alt=""
      aria-hidden="true"
      width={40}
      height={34}
      className="pointer-events-none absolute -top-3 -left-1.5 w-7 max-w-none -rotate-[16deg]"
    />
  );
}
