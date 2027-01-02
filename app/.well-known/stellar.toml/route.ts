import * as StellarSdk from "@stellar/stellar-sdk";
import { NextResponse } from "next/server";
import { environment } from "@/lib/environment";

/**
 * SEP-1 Stellar Info File (`/.well-known/stellar.toml`).
 *
 * Publishes Jumpa's client-domain `SIGNING_KEY` for SEP-10 `client_domain`
 * attribution (required by institutional anchors such as MoneyGram Access)
 * and lists Jumpa's public organization metadata and fee account.
 */
export async function GET() {
  let signingKey = environment.STELLAR_CLIENT_DOMAIN_PUBLIC_KEY.trim();
  if (!signingKey && environment.STELLAR_CLIENT_DOMAIN_SIGNING_KEY.trim()) {
    try {
      signingKey = StellarSdk.Keypair.fromSecret(
        environment.STELLAR_CLIENT_DOMAIN_SIGNING_KEY.trim(),
      ).publicKey();
    } catch {
      // Ignore malformed secret; omit SIGNING_KEY
    }
  }

  // Fallback to fee account public key if no dedicated client-domain key is set
  let feeAccount = environment.FEE_WALLET_STELLAR.trim();
  if (!feeAccount && environment.SPONSORED_FEE_STELLAR_KEY.trim()) {
    try {
      feeAccount = StellarSdk.Keypair.fromSecret(
        environment.SPONSORED_FEE_STELLAR_KEY.trim(),
      ).publicKey();
    } catch {
      // Ignore
    }
  }

  const lines: string[] = [
    'VERSION = "2.2.0"',
    'NETWORK_PASSPHRASE = "Public Global Stellar Network ; September 2015"',
  ];

  if (signingKey) {
    lines.push(`SIGNING_KEY = "${signingKey}"`);
  }
  if (feeAccount) {
    lines.push(`ACCOUNTS = ["${feeAccount}"]`);
  }

  lines.push(
    "",
    "[DOCUMENTATION]",
    'ORG_NAME = "Jumpa"',
    'ORG_DBA = "Jumpa Wallet"',
    'ORG_URL = "https://usejumpa.com"',
    'ORG_LOGO = "https://usejumpa.com/icons/icon-512.png"',
    'ORG_DESCRIPTION = "Chat-native multi-chain stablecoin wallet & DeFi gateway on Stellar."',
    'ORG_OFFICIAL_EMAIL = "support@usejumpa.com"',
    'ORG_SUPPORT_EMAIL = "support@usejumpa.com"',
    "",
  );

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
