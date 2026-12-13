import { connectDB } from "@/lib/db";
import { SavingsPlan, type ISavingsPlan } from "@/models/SavingsPlan";
import { SavingsTransaction } from "@/models/SavingsTransaction";
import { createSavingsTransaction } from "@/lib/functions/savingsFunctions";

export interface DailyInterestRunResult {
  processedPlans: number;
  skippedPlans: number;
  maturedPlans: number;
  totalInterestCredited: {
    NGN: number;
    USDC: number;
  };
  errors: Array<{ planId: string; error: string }>;
}

/**
 * Returns the date in YYYY-MM-DD (UTC).
 */
export function getUtcDateString(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Calculates number of full calendar days between two UTC date strings (YYYY-MM-DD).
 */
export function getDayDiff(startDateStr: string, endDateStr: string): number {
  const [sy, sm, sd] = startDateStr.split("-").map(Number);
  const [ey, em, ed] = endDateStr.split("-").map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24)));
}

/**
 * Calculates simple interest for an exact number of calendar days.
 * Interest = balance * (APY / 100) * (days / 365)
 * Precision: 6 decimal places for USDC, 2 decimal places for NGN.
 */
export function calculateInterestForPeriod(
  balance: number,
  lockedApy: number,
  days: number,
  currency: "NGN" | "USDC" = "NGN",
): number {
  if (balance <= 0 || !lockedApy || lockedApy <= 0 || days <= 0) return 0;
  const yieldAmount = (balance * (lockedApy / 100) * days) / 365;
  const precision = currency === "NGN" ? 2 : 6;
  return Number(yieldAmount.toFixed(precision));
}

/**
 * Calculates simple daily interest based on active balance and locked APY.
 */
export function calculateDailyInterest(
  balance: number,
  lockedApy: number,
  currency: "NGN" | "USDC" = "NGN",
): number {
  return calculateInterestForPeriod(balance, lockedApy, 1, currency);
}

const INTEREST_WRITE_CONCURRENCY = 8;

type ActiveInterestPlan = Pick<
  ISavingsPlan,
  | "_id"
  | "userId"
  | "kind"
  | "currentAmount"
  | "apy"
  | "currency"
  | "lastAccruedDate"
  | "startDate"
  | "endDate"
  | "createdAt"
  | "status"
>;

const ACTIVE_INTEREST_PLAN_PROJECTION = {
  _id: 1,
  userId: 1,
  kind: 1,
  currentAmount: 1,
  apy: 1,
  currency: 1,
  lastAccruedDate: 1,
  startDate: 1,
  endDate: 1,
  createdAt: 1,
  status: 1,
} as const;

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let index = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (index < items.length) {
        const current = items[index++];
        await worker(current);
      }
    }),
  );
}

async function maturePlanWithoutInterest(
  planId: string,
  todayStr: string,
): Promise<boolean> {
  const updateRes = await SavingsPlan.updateOne(
    { _id: planId, status: "Active" },
    { $set: { status: "Matured", lastAccruedDate: todayStr } },
  );
  return updateRes.modifiedCount > 0;
}

/**
 * Processes daily midnight interest accrual across all active plans.
 *
 * Features:
 * - Anti-Sniping Protection: Inspects deposit history in the last 24h in a single
 *   batched aggregation and excludes un-matured deposits from today's yield.
 * - Multi-day catch-up: Accrues missing calendar days if cron is delayed.
 * - Segregated Ledger: Stores interest strictly in `interestEarned` (leaving `currentAmount` principal uncompounded).
 * - Atomic Compare-And-Swap (CAS): Guards against concurrent duplicate cron executions.
 * - Maturity Handling: Matures locked plans when the end date is reached.
 * - Currency-aware precision: 6 decimals for USDC, 2 decimals for NGN.
 */
export async function processDailySavingsInterest(
  referenceDate: Date = new Date(),
): Promise<DailyInterestRunResult> {
  await connectDB();
  const todayStr = getUtcDateString(referenceDate);

  const result: DailyInterestRunResult = {
    processedPlans: 0,
    skippedPlans: 0,
    maturedPlans: 0,
    totalInterestCredited: { NGN: 0, USDC: 0 },
    errors: [],
  };

  // Find all active savings plans with a positive balance that haven't accrued today
  const activePlans = await SavingsPlan.find(
    {
      status: "Active",
      currentAmount: { $gt: 0 },
      lastAccruedDate: { $ne: todayStr },
    },
    ACTIVE_INTEREST_PLAN_PROJECTION,
  ).lean<ActiveInterestPlan[]>();

  if (activePlans.length === 0) {
    return result;
  }

  // 24-hour maturation cutoff: deposits made after this timestamp cannot earn today's yield
  const twentyFourHoursAgo = new Date(
    referenceDate.getTime() - 24 * 60 * 60 * 1000,
  );

  // Pre-compute elapsed days and maturity boundary so we only batch-query 24h deposits for eligible candidates
  const candidates: Array<{
    plan: ActiveInterestPlan;
    daysElapsed: number;
    isPlanMatured: boolean;
  }> = [];
  const matureOnlyPlans: ActiveInterestPlan[] = [];

  for (const plan of activePlans) {
    const baselineStartStr =
      plan.lastAccruedDate ||
      getUtcDateString(
        new Date(plan.startDate || plan.createdAt || referenceDate),
      );

    let effectiveEndStr = todayStr;
    let isPlanMatured = false;

    if (plan.kind === "lock" && plan.endDate) {
      const lockEndDateStr = getUtcDateString(new Date(plan.endDate));
      if (referenceDate >= new Date(plan.endDate)) {
        isPlanMatured = true;
        // Only accrue interest up to the lock maturity date
        if (lockEndDateStr < effectiveEndStr) {
          effectiveEndStr = lockEndDateStr;
        }
      }
    }

    const daysElapsed = getDayDiff(baselineStartStr, effectiveEndStr);

    if (daysElapsed <= 0) {
      if (isPlanMatured && plan.status === "Active") {
        matureOnlyPlans.push(plan);
      } else {
        result.skippedPlans += 1;
      }
      continue;
    }

    candidates.push({ plan, daysElapsed, isPlanMatured });
  }

  // Anti-Sniping Protection: Single batched aggregation for all 24h deposits across candidates
  const recentDepositsByPlan = new Map<string, number>();
  if (candidates.length > 0) {
    const candidatePlanIds = candidates.map((c) => c.plan._id);
    const recentDepositTotals = await SavingsTransaction.aggregate<{
      _id: string;
      total: number;
    }>([
      {
        $match: {
          planId: { $in: candidatePlanIds },
          kind: { $in: ["deposit", "top_up"] },
          at: { $gte: twentyFourHoursAgo },
        },
      },
      {
        $group: {
          _id: "$planId",
          total: { $sum: "$amount" },
        },
      },
    ]);

    for (const row of recentDepositTotals) {
      recentDepositsByPlan.set(String(row._id), row.total || 0);
    }
  }

  // Mature locked plans that had 0 elapsed days to accrue
  await runWithConcurrency(
    matureOnlyPlans,
    INTEREST_WRITE_CONCURRENCY,
    async (plan) => {
      try {
        if (await maturePlanWithoutInterest(plan._id, todayStr)) {
          result.maturedPlans += 1;
        }
        result.skippedPlans += 1;
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.error(
          `[SavingsInterest] Failed maturing plan ${plan._id}:`,
          err,
        );
        result.errors.push({ planId: plan._id, error: errorMsg });
      }
    },
  );

  // Process interest accrual with bounded concurrency
  await runWithConcurrency(
    candidates,
    INTEREST_WRITE_CONCURRENCY,
    async ({ plan, daysElapsed, isPlanMatured }) => {
      try {
        const unMaturedDepositAmount =
          recentDepositsByPlan.get(String(plan._id)) ?? 0;

        // Eligible principal balance is active balance minus un-matured recent top-ups
        const eligibleBalance = Math.min(
          plan.currentAmount,
          Math.max(0, plan.currentAmount - unMaturedDepositAmount),
        );

        const cur = plan.currency === "NGN" ? "NGN" : "USDC";
        const interestToAdd =
          eligibleBalance > 0
            ? calculateInterestForPeriod(eligibleBalance, plan.apy, daysElapsed, cur)
            : 0;

        if (interestToAdd <= 0) {
          if (isPlanMatured && plan.status === "Active") {
            if (await maturePlanWithoutInterest(plan._id, todayStr)) {
              result.maturedPlans += 1;
            }
          }
          result.skippedPlans += 1;
          return;
        }

        // Atomic Compare-And-Swap update: guards against concurrent cron workers
        // Notice: interestToAdd is incremented into interestEarned (leaving currentAmount principal clean)
        const session = await SavingsPlan.startSession();
        let updatedPlan: ISavingsPlan | null = null;
        let raced = false;
        try {
          await session.withTransaction(async () => {
            updatedPlan = await SavingsPlan.findOneAndUpdate(
              {
                _id: plan._id,
                status: "Active",
                lastAccruedDate: { $ne: todayStr },
              },
              {
                $inc: { interestEarned: interestToAdd },
                $set: {
                  lastAccruedDate: todayStr,
                  ...(isPlanMatured ? { status: "Matured" } : {}),
                },
              },
              { returnDocument: "after", session },
            ).lean<ISavingsPlan>();

            if (!updatedPlan) {
              // Race condition: another worker already accrued this plan for today
              raced = true;
              return;
            }

            // Record an immutable savings transaction ledger entry
            await createSavingsTransaction(
              {
                planId: plan._id,
                userId: plan.userId,
                currency: plan.currency,
                kind: "interest",
                amount: interestToAdd,
                at: referenceDate,
              },
              session,
            );
          });
        } finally {
          await session.endSession();
        }

        if (raced) {
          result.skippedPlans += 1;
          return;
        }

        result.processedPlans += 1;
        if (isPlanMatured) result.maturedPlans += 1;

        result.totalInterestCredited[cur] = Number(
          (result.totalInterestCredited[cur] + interestToAdd).toFixed(
            cur === "NGN" ? 2 : 6,
          ),
        );
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.error(
          `[SavingsInterest] Failed processing plan ${plan._id}:`,
          err,
        );
        result.errors.push({
          planId: plan._id,
          error: errorMsg,
        });
      }
    },
  );

  return result;
}
