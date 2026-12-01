import "./load-env";
import mongoose from "mongoose";
import { sweepPendingKycVerifications } from "@/lib/functions/kycFunctions";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

/**
 * Finalizes pending KYC verifications whose 30-minute cooldown (`resolveAt`) has elapsed.
 * Usage: `npm run finalize-kyc` — run every 5–10 minutes via cron.
 */
async function main() {
  const started = Date.now();
  const summary = await sweepPendingKycVerifications();
  const reasonsStr =
    summary.stillPending > 0
      ? ` | stillPendingReasons=${JSON.stringify(summary.stillPendingReasons)}`
      : "";
  console.log(
    `[FinalizeKYC] checked ${summary.checked}, approved ${summary.approved}, failed ${summary.failed}, stillPending ${summary.stillPending}, errors ${summary.errors}${reasonsStr} (${Date.now() - started}ms)`,
  );
}

main()
  .then(() => mongoose.disconnect())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`[FinalizeKYC] Run failed: ${formatOneLineError(err)}`);
    process.exit(1);
  });
