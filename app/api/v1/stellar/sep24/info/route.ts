import { type NextRequest, NextResponse } from "next/server";
import {
  getSep24AnchorPresets,
  resolveAnchorConfig,
} from "@/lib/chains/stellar/sep10";
import { getSep24Info } from "@/lib/chains/stellar/sep24";
import { requireActiveUser } from "@/lib/functions/permissionFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

/** Vercy replaces 502/504 replies with its own HTML page, so a failed provider answers 424. */
const PROVIDER_FAILED = 424;

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * GET /api/v1/stellar/sep24/info?anchor=anclap
 *
 * Returns available SEP-24 anchor presets and, if an `anchor` query parameter
 * is provided, dynamically resolves its SEP-1 `stellar.toml` and live SEP-24
 * `/info` metadata (supported assets, min/max limits, fees).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireActiveUser({
      rateLimit: { tier: "medium", action: "sep24_info" },
    });
    if (!auth.ok) return auth.response;

    const presets = getSep24AnchorPresets();
    const anchorParam = req.nextUrl.searchParams.get("anchor")?.trim().toLowerCase();

    if (!anchorParam) {
      return NextResponse.json({
        success: true,
        data: { presets },
      });
    }

    // Only allow configured anchor presets to prevent SSRF via arbitrary domains
    const preset = presets.find(
      (p) => p.id === anchorParam || p.domain.toLowerCase() === anchorParam,
    );
    if (!preset) {
      return NextResponse.json(
        { success: false, error: "Unsupported SEP-24 anchor" },
        { status: 400 },
      );
    }

    const config = await resolveAnchorConfig(preset.domain);
    const info = await getSep24Info(config.transferServerSep24);

    return NextResponse.json({
      success: true,
      data: {
        preset,
        config: {
          domain: config.domain,
          network: config.network,
          webAuthEndpoint: config.webAuthEndpoint,
          transferServerSep24: config.transferServerSep24,
          signingKey: config.signingKey,
        },
        info,
        presets,
      },
    });
  } catch (err) {
    console.error(`[SEP24 Info] Error: ${formatOneLineError(err)}`);
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Unable to query SEP-24 anchor info",
      },
      { status: PROVIDER_FAILED },
    );
  }
}
