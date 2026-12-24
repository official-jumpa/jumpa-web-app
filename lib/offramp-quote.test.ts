import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  cashOutCardFees,
  cashOutFeeRows,
  chatCashOutFeeNote,
  chatNairaCashOutFeeNote,
  maxCashOutNaira,
  nairaForTokens,
  OFFRAMP_QUOTE_SAMPLE,
  offrampRates,
  planNairaCashOut,
  planTokenCashOut,
  roundTokens,
  tokensForNaira,
  UNLIMITED,
} from "./offramp-quote";

// A quote for 10 tokens at ₦1,450 with a 1% fee taken off the payout.
const QUOTE = { rate: 1450, destination: { amount: 14355 } };

describe("offramp rates", () => {
  test("the net rate is the payout per token, not the plain rate", () => {
    const rates = offrampRates(QUOTE);
    assert.equal(rates?.net, 1435.5);
    assert.equal(rates?.feeIncluded, true);
  });

  test("the sample size is the one the quote is asked for", () => {
    assert.equal(OFFRAMP_QUOTE_SAMPLE, 10);
    assert.equal(offrampRates(QUOTE, 5)?.net, 2871);
  });

  test("no fee is reported when the payout matches the plain rate", () => {
    const rates = offrampRates({ rate: 1450, destination: { amount: 14500 } });
    assert.equal(rates?.net, 1450);
    assert.equal(rates?.feeIncluded, false);
  });

  test("string figures are read as numbers", () => {
    const rates = offrampRates({
      rate: "1450",
      destination: { amount: "14355.00" },
    });
    assert.equal(rates?.net, 1435.5);
    assert.equal(rates?.feeIncluded, true);
  });

  test("a tokens-per-naira rate is turned round before comparing", () => {
    const rates = offrampRates({
      rate: 1 / 1450,
      destination: { amount: 14355 },
    });
    assert.equal(rates?.net, 1435.5);
    assert.equal(rates?.feeIncluded, true);
  });

  test("a reply without a payout falls back to the plain rate", () => {
    assert.deepEqual(offrampRates({ rate: 1450 }), {
      net: 1450,
      plain: 1450,
      feeIncluded: false,
    });
    assert.deepEqual(offrampRates({ rate: 1450, destination: { amount: 0 } }), {
      net: 1450,
      plain: 1450,
      feeIncluded: false,
    });
  });

  test("the plain rate is kept beside the net one", () => {
    assert.equal(offrampRates(QUOTE)?.plain, 1450);
  });

  test("a payout above the quoted rate is never read as a negative fee", () => {
    const rates = offrampRates({ rate: 1400, destination: { amount: 14500 } });
    assert.deepEqual(rates, { net: 1450, plain: 1450, feeIncluded: false });
  });

  test("a gap too wide to be a fee keeps the payout rate", () => {
    const rates = offrampRates({ rate: 1450, destination: { amount: 7250 } });
    assert.deepEqual(rates, { net: 725, plain: 725, feeIncluded: false });
    assert.ok(rates);
    assert.equal(planTokenCashOut(10, rates, UNLIMITED)?.send, 10);
  });

  test("a gap of up to 10% still counts as a fee", () => {
    const rates = offrampRates({ rate: 1000, destination: { amount: 9000 } });
    assert.equal(rates?.feeIncluded, true);
    assert.equal(rates?.plain, 1000);
  });

  test("a reply with nothing usable gives no rate", () => {
    assert.equal(offrampRates({}), null);
    assert.equal(offrampRates({ rate: "n/a" }), null);
  });
});

describe("converting at the net rate", () => {
  const net = 1435.5;

  test("tokens sent give the naira that arrives after the fee", () => {
    // 3.45 tokens at the plain ₦1,450 are worth ₦5,002; the fee leaves ₦4,952.
    assert.equal(nairaForTokens(3.45, net), 4952);
    assert.equal(nairaForTokens(100, net), 143550);
  });

  test("naira typed sends enough tokens for the bank to get it", () => {
    const tokens = tokensForNaira(5000, net);
    assert.equal(tokens, 3.4832);
    assert.ok(tokens * net >= 5000);
    // Never more than one 4-place step over.
    assert.ok(tokens * net - 5000 < net / 1e4);
  });

  test("an exact division does not add a step", () => {
    assert.equal(tokensForNaira(14355, net), 10);
    assert.equal(tokensForNaira(1435.5, net), 1);
  });

  test("the two directions agree to the naira", () => {
    for (const naira of [1000, 5000, 10000, 250000, 1234567]) {
      assert.ok(nairaForTokens(tokensForNaira(naira, net), net) >= naira);
      assert.ok(nairaForTokens(tokensForNaira(naira, net), net) <= naira + 1);
    }
  });

  test("nothing entered or no rate gives zero", () => {
    assert.equal(nairaForTokens(0, net), 0);
    assert.equal(nairaForTokens(5, 0), 0);
    assert.equal(tokensForNaira(0, net), 0);
    assert.equal(tokensForNaira(5000, 0), 0);
    assert.equal(tokensForNaira(Number.NaN, net), 0);
  });
});

describe("fees on top of a token amount", () => {
  const rates = { net: 1435.5, plain: 1450, feeIncluded: true };
  const wallet = { balance: 100, spendable: 99.65 };

  test("the fee is added, so the bank gets the amount's full worth", () => {
    const plan = planTokenCashOut(3.45, rates, wallet);
    assert.deepEqual(plan, {
      send: 3.4849,
      bankGets: 5002,
      serviceFee: 0.0349,
      feesFromAmount: false,
    });
    // 3.45 at the plain rate is ₦5,002.5.
    assert.equal(Math.floor(3.45 * rates.plain), plan?.bankGets);
  });

  test("the amount plus its fee is what is sent", () => {
    for (const tokens of [1.5, 3.45, 10, 25, 50, 98.123456]) {
      const plan = planTokenCashOut(tokens, rates, wallet);
      assert.ok(plan && !plan.feesFromAmount);
      assert.equal(plan.send, roundTokens(tokens + plan.serviceFee));
      assert.ok(plan.bankGets >= Math.floor(tokens * rates.plain));
    }
  });

  test("whatever the balance can't cover comes out of the amount", () => {
    // 99 + 1% is 99.9901, more than the 99.65 left once the network fee is held back.
    const plan = planTokenCashOut(99, rates, wallet);
    assert.equal(plan?.send, 99.65);
    assert.equal(plan?.feesFromAmount, true);
    assert.equal(plan?.bankGets, Math.floor(99.65 * rates.net));
  });

  test("the whole balance sends everything the network fee leaves", () => {
    const plan = planTokenCashOut(100, rates, wallet);
    assert.equal(plan?.send, 99.65);
    assert.equal(plan?.bankGets, 143047);
    assert.equal(plan?.serviceFee, 0.9965);
    assert.equal(plan?.feesFromAmount, true);
  });

  test("more than the balance is refused", () => {
    assert.equal(planTokenCashOut(100.01, rates, wallet), null);
  });

  test("a network fee bigger than the balance leaves nothing to send", () => {
    assert.equal(
      planTokenCashOut(0.3, rates, { balance: 0.3, spendable: 0 }),
      null,
    );
  });

  test("without a service fee the amount is sent as typed", () => {
    const flat = { net: 1450, plain: 1450, feeIncluded: false };
    assert.deepEqual(planTokenCashOut(10, flat, wallet), {
      send: 10,
      bankGets: 14500,
      serviceFee: 0,
      feesFromAmount: false,
    });
    // Only the network fee is short, so only it comes out of the amount.
    assert.equal(planTokenCashOut(100, flat, wallet)?.send, 99.65);
  });

  test("a spendable balance with dust past 4 places is never overspent", () => {
    const plan = planTokenCashOut(100, rates, {
      balance: 100,
      spendable: 98.765433,
    });
    assert.equal(plan?.send, 98.7654);
  });

  test("no limit prices an amount the balance can't cover", () => {
    assert.equal(planTokenCashOut(500, rates, UNLIMITED)?.send, 505.0506);
  });

  test("nothing typed or no rate gives no plan", () => {
    assert.equal(planTokenCashOut(0, rates, wallet), null);
    assert.equal(planTokenCashOut(5, { ...rates, net: 0 }, wallet), null);
  });
});

describe("a naira amount with fees on top", () => {
  const rates = { net: 1435.5, plain: 1450, feeIncluded: true };
  const wallet = { balance: 100, spendable: 99.65 };

  test("enough is sent for the bank to get exactly what was typed", () => {
    assert.deepEqual(planNairaCashOut(5000, rates, wallet), {
      send: 3.4832,
      bankGets: 5000,
      serviceFee: 0.0348,
      feesFromAmount: false,
    });
  });

  test("the most the fees fit on top of still reaches the bank in full", () => {
    const most = nairaForTokens(99.65, rates.net);
    assert.equal(most, 143047);
    const plan = planNairaCashOut(most, rates, wallet);
    assert.equal(plan?.bankGets, most);
    assert.equal(plan?.feesFromAmount, false);
  });

  test("past that, everything spendable goes and the fees come out of the amount", () => {
    // ₦143,100 is worth 98.69 at the plain rate: the balance holds it, not its fees.
    const plan = planNairaCashOut(143100, rates, wallet);
    assert.deepEqual(plan, {
      send: 99.65,
      bankGets: 143047,
      serviceFee: 0.9965,
      feesFromAmount: true,
    });
    assert.ok((plan?.bankGets ?? 0) < 143100);
  });

  test("the balance's whole worth can be typed, and no more", () => {
    const max = maxCashOutNaira(rates, wallet);
    assert.equal(max, 145000);
    assert.equal(planNairaCashOut(max, rates, wallet)?.send, 99.65);
    assert.equal(planNairaCashOut(max + 1, rates, wallet), null);
  });

  test("a network fee bigger than the balance leaves nothing to send", () => {
    const empty = { balance: 0.3, spendable: 0 };
    assert.equal(planNairaCashOut(400, rates, empty), null);
    assert.equal(maxCashOutNaira(rates, empty), 0);
  });

  test("no limit prices an amount the balance can't cover", () => {
    assert.equal(
      planNairaCashOut(500000, rates, UNLIMITED)?.feesFromAmount,
      false,
    );
  });

  test("nothing typed gives no plan", () => {
    assert.equal(planNairaCashOut(0, rates, wallet), null);
  });
});

describe("the chat's note on a naira cash-out", () => {
  const rates = { net: 1435.5, plain: 1450, feeIncluded: true };
  const flat = { net: 1450, plain: 1450, feeIncluded: false };
  const wallet = { balance: 100, spendable: 99.65 };

  test("fees on top come from the balance and the bank gets the full naira", () => {
    const plan = planNairaCashOut(200000, rates, UNLIMITED);
    assert.ok(plan);
    const note = chatNairaCashOutFeeNote(200000, plan, 0, "USDC");
    assert.match(
      note,
      /the fees \(the \*\*1\.3932 USDC\*\* service fee\) come from the rest of their balance/,
    );
    assert.match(note, /the bank gets the full \*\*₦200,000\*\*/);
  });

  test("fees from the amount name the smaller payout", () => {
    const plan = planNairaCashOut(143100, rates, wallet);
    assert.ok(plan);
    const note = chatNairaCashOutFeeNote(143100, plan, 0.35, "USDC");
    assert.match(note, /can't cover the fees on top of \*\*₦143,100\*\*/);
    assert.match(
      note,
      /\*\*99\.65 USDC\*\* is being cashed out and the bank gets \*\*₦143,047\*\*, not ₦143,100/,
    );
  });

  test("nothing to say when the fees change nothing", () => {
    const plan = planNairaCashOut(14500, flat, wallet);
    assert.ok(plan);
    assert.equal(chatNairaCashOutFeeNote(14500, plan, 0.35, "USDC"), "");
    assert.equal(chatNairaCashOutFeeNote(14500, plan, 0, "USDC"), "");
  });
});

describe("fees on the chat's cash-out card", () => {
  test("no fees, no figures", () => {
    assert.equal(cashOutCardFees(10, 0, 0, false), undefined);
  });

  test("a service fee alone leaves the total at what is sent", () => {
    assert.deepEqual(cashOutCardFees(138.5485, 0.1332, 0, false), {
      service: 0.1332,
      network: 0,
      total: 138.5485,
      fromAmount: false,
    });
  });

  test("a network fee is added to the total", () => {
    assert.deepEqual(cashOutCardFees(99.65, 0.9965, 0.35, true), {
      service: 0.9965,
      network: 0.35,
      total: 100,
      fromAmount: true,
    });
  });
});

describe("fee rows on a cash-out review", () => {
  const rates = { net: 1435.5, plain: 1450, feeIncluded: true };

  test("each fee, then everything that leaves the balance", () => {
    const plan = planTokenCashOut(3.45, rates, {
      balance: 100,
      spendable: 99.65,
    });
    assert.deepEqual(cashOutFeeRows(plan, 0.35, "USDC"), [
      { label: "Service fee", value: "0.0349 USDC" },
      { label: "Network fee", value: "0.35 USDC" },
      { label: "Total from balance", value: "3.8349 USDC" },
    ]);
  });

  test("the whole balance leaves when the fees came out of the amount", () => {
    const plan = planTokenCashOut(100, rates, {
      balance: 100,
      spendable: 99.65,
    });
    assert.equal(cashOutFeeRows(plan, 0.35, "USDC").at(-1)?.value, "100 USDC");
  });

  test("large figures are grouped", () => {
    const plan = planTokenCashOut(2500, rates, UNLIMITED);
    assert.equal(
      cashOutFeeRows(plan, 0, "USDT").at(-1)?.value,
      "2,525.2526 USDT",
    );
  });

  test("no fees, no rows", () => {
    const flat = { net: 1450, plain: 1450, feeIncluded: false };
    assert.deepEqual(
      cashOutFeeRows(planTokenCashOut(10, flat, UNLIMITED), 0, "USDC"),
      [],
    );
    assert.deepEqual(cashOutFeeRows(null, 0, "USDC"), []);
  });

  test("a known network fee shows before there is an amount", () => {
    assert.deepEqual(cashOutFeeRows(null, 0.35, "USDC"), [
      { label: "Network fee", value: "0.35 USDC" },
    ]);
  });
});

describe("the chat's note on a token cash-out", () => {
  const rates = { net: 1435.5, plain: 1450, feeIncluded: true };
  const flat = { net: 1450, plain: 1450, feeIncluded: false };
  const wallet = { balance: 100, spendable: 99.65 };

  test("fees on top are named and the full value reaches the bank", () => {
    const plan = planTokenCashOut(3.45, rates, wallet);
    assert.ok(plan);
    const note = chatCashOutFeeNote(3.45, plan, 0.35, "USDC");
    assert.match(
      note,
      /the fees \(the \*\*0\.0349 USDC\*\* service fee and the \*\*0\.35 USDC\*\* network fee\)/,
    );
    assert.match(note, /\*\*3\.4849 USDC\*\* is being cashed out/);
    assert.match(note, /full value of \*\*3\.45 USDC\*\*/);
  });

  test("fees from the amount say the whole balance is used", () => {
    const plan = planTokenCashOut(100, rates, wallet);
    assert.ok(plan);
    const note = chatCashOutFeeNote(100, plan, 0.35, "USDC");
    assert.match(note, /can't cover the fees on top of \*\*100 USDC\*\*/);
    assert.match(
      note,
      /\*\*0\.9965 USDC\*\* service fee and the \*\*0\.35 USDC\*\* network fee/,
    );
    assert.match(note, /\*\*99\.65 USDC\*\* is being cashed out/);
  });

  test("only the fees that apply are named", () => {
    const plan = planTokenCashOut(100, flat, wallet);
    assert.ok(plan);
    const note = chatCashOutFeeNote(100, plan, 0.35, "USDC");
    assert.match(note, /the fees \(the \*\*0\.35 USDC\*\* network fee\)/);
    assert.doesNotMatch(note, /service fee/);
  });

  test("nothing to say when the fees change nothing", () => {
    const onlyNetwork = planTokenCashOut(10, flat, wallet);
    assert.ok(onlyNetwork);
    assert.equal(chatCashOutFeeNote(10, onlyNetwork, 0.35, "USDC"), "");
    const none = planTokenCashOut(10, flat, UNLIMITED);
    assert.ok(none);
    assert.equal(chatCashOutFeeNote(10, none, 0, "USDC"), "");
  });
});
