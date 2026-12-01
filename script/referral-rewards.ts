import "./load-env";
import mongoose from "mongoose";
import { sweepReferrals } from "@/lib/referrals/progress";
import { formatOneLineError } from "@/lib/utils/api-best-practices";

/**
 * Pays every referral that has met the rules but was missed by the live hooks.
 * Usage: `npm run referral-rewards` — one pass, for the Vercy cron (every 10 minutes).
 */
async function main() {
  const started = Date.now();
  const summary = await sweepReferrals();
  console.log(
    `[ReferralRewards] checked ${summary.checked}, rewarded ${summary.rewarded}, awaiting KYC ${summary.awaitingKyc}, awaiting trade ${summary.awaitingTransaction}, duplicate ID ${summary.duplicateId}, failed ${summary.failed} (${Date.now() - started}ms)`,
  );
}

// A run killed for memory (SIGKILL) can't log; a stop request can.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    console.error(`[ReferralRewards] Stopped by ${signal}`);
    process.exit(1);
  });
}

// Disconnect before exiting so the failure line reaches the log.
main()
  .catch((err) => {
    console.error(`[ReferralRewards] Run failed: ${formatOneLineError(err)}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect().catch(() => {}))
  .finally(() => process.exit());
