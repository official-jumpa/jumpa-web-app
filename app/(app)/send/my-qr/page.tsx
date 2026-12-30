import type { Metadata } from "next";
import { MyQrView } from "@/components/send/pay-me/my-qr-view";

export const metadata: Metadata = { title: "My QR" };

export default function MyQrPage() {
  return <MyQrView />;
}
