import assert from "node:assert/strict";
import { afterEach, before, describe, test } from "node:test";

// Never connects: the cached connection below short-circuits connectDB, and this URI is unreachable.
process.env.MONGO_URI = "mongodb://127.0.0.1:1/jumpa_cash_out_limit_test";
globalThis._mongooseConn = { readyState: 1 } as typeof globalThis._mongooseConn;

type Row = {
  _id: string;
  userId: string;
  type: "OFFRAMP";
  status: "PENDING";
  amount: string;
  token: string;
  txHash?: string;
  rampDetails: { provider: string; reference: string; fiatAmount?: number };
};

/** A cash-out whose crypto has been sent: txHash no longer holds the reference. */
const sent = (ref: string, fiatAmount?: number): Row => ({
  _id: `tx_${ref}`,
  userId: "user_test",
  type: "OFFRAMP",
  status: "PENDING",
  amount: "5",
  token: "USDC",
  txHash: `hash_${ref}`,
  rampDetails: { provider: "switch", reference: ref, fiatAmount },
});

/** An order whose crypto never went out: txHash still holds the reference. */
const unsent = (ref: string): Row => ({ ...sent(ref), txHash: ref });

let mod: typeof import("./functions/transactionFunctions");
let Transaction: typeof import("@/models/Transaction").Transaction;
let SwitchService: typeof import("@/lib/switch").SwitchService;
const originals: Array<() => void> = [];

/** Pending rows the lookup returns (newest first), and each reference's Switch status. */
function stub(rows: Row[] | Error, switchStatus: Record<string, string> = {}) {
  const find = Transaction.find;
  const updateOne = Transaction.updateOne;
  const status = SwitchService.getTransactionStatus;
  originals.push(() => {
    Transaction.find = find;
    Transaction.updateOne = updateOne;
    SwitchService.getTransactionStatus = status;
  });
  const checked: string[] = [];
  Transaction.find = (() => ({
    sort: () => ({
      lean: async () => {
        if (rows instanceof Error) throw rows;
        return rows;
      },
    }),
  })) as unknown as typeof Transaction.find;
  // A landed or failed payout is written back; reporting no change skips notifications.
  Transaction.updateOne = (async () => ({
    modifiedCount: 0,
  })) as unknown as typeof Transaction.updateOne;
  SwitchService.getTransactionStatus = async (reference: string) => {
    checked.push(reference);
    return {
      success: true,
      data: { status: switchStatus[reference] ?? "PROCESSING" },
    };
  };
  return checked;
}

before(async () => {
  mod = await import("./functions/transactionFunctions");
  ({ Transaction } = await import("@/models/Transaction"));
  ({ SwitchService } = await import("@/lib/switch"));
});

afterEach(() => {
  while (originals.length) originals.pop()?.();
});

describe("cash-outs on their way", () => {
  test("the limit is two", () => {
    assert.equal(mod.MAX_CASH_OUTS_IN_FLIGHT, 2);
  });

  test("one sent cash-out on its way does not hold up the next", async () => {
    stub([sent("a", 5000)]);
    assert.equal(await mod.findCashOutsAtLimit("user_test"), null);
  });

  test("two sent cash-outs on their way hold up the next", async () => {
    stub([sent("a", 5000), sent("b", 3000)]);
    const held = await mod.findCashOutsAtLimit("user_test");
    assert.deepEqual(
      held?.map((t) => t.rampDetails?.reference),
      ["a", "b"],
    );
  });

  test("checking stops once the limit is reached", async () => {
    const checked = stub([sent("a"), sent("b"), sent("c")]);
    await mod.findCashOutsAtLimit("user_test");
    assert.deepEqual(checked, ["a", "b"]);
  });

  test("a cash-out that has landed no longer counts", async () => {
    stub([sent("a"), sent("b")], { b: "COMPLETED" });
    assert.equal(await mod.findCashOutsAtLimit("user_test"), null);
  });

  test("a cash-out that failed no longer counts", async () => {
    stub([sent("a"), sent("b")], { a: "FAILED" });
    assert.equal(await mod.findCashOutsAtLimit("user_test"), null);
  });

  test("orders whose crypto never went out are not counted or checked", async () => {
    const checked = stub([
      unsent("a"),
      sent("b"),
      unsent("c"),
      { ...sent("d"), txHash: undefined },
    ]);
    assert.equal(await mod.findCashOutsAtLimit("user_test"), null);
    assert.deepEqual(checked, ["b"]);
  });

  test("a failed lookup never blocks", async () => {
    stub(new Error("db down"));
    assert.equal(await mod.findCashOutsAtLimit("user_test"), null);
  });
});

describe("what the user is told", () => {
  test("two cash-outs name both amounts", () => {
    assert.equal(
      mod.describeCashOutsInFlight([sent("a", 5000), sent("b", 3000)] as never),
      "Your last 2 cash-outs of ₦5,000 and ₦3,000 are still on their way to your bank. You can start a new one as soon as one of them lands.",
    );
  });

  test("an amount without naira falls back to the crypto sent", () => {
    assert.equal(
      mod.describeCashOutsInFlight([sent("a", 5000), sent("b")] as never),
      "Your last 2 cash-outs of ₦5,000 and 5 USDC are still on their way to your bank. You can start a new one as soon as one of them lands.",
    );
  });

  test("a single cash-out reads as before", () => {
    assert.equal(
      mod.describeCashOutsInFlight([sent("a", 5000)] as never),
      "Your last cash-out of ₦5,000 is still on its way to your bank. You can start a new one as soon as it lands.",
    );
  });
});
