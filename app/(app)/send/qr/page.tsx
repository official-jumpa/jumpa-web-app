import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { QrLanding } from "@/components/send/scan/qr-landing";
import { normalizeJumpaTag } from "@/lib/qr-pay";

export const metadata: Metadata = { title: "Confirm recipient" };

/** Where a Jumpa code opened with a phone's own camera lands. */
export default async function SendQrPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const read = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };

  const tag = normalizeJumpaTag(read("tag") || read("to"));
  if (!tag) redirect("/send/scan");

  const amount = read("amount");
  return (
    <QrLanding
      tag={tag}
      amount={Number(amount) > 0 ? amount : undefined}
      currency={(read("currency") || "NGN").toUpperCase()}
    />
  );
}
