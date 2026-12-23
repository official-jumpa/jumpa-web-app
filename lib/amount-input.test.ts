import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeAmount, parseAmountInput } from "./amount-input";

test("plain and English-style amounts", () => {
  assert.equal(parseAmountInput("5000"), 5000);
  assert.equal(parseAmountInput("5000.50"), 5000.5);
  assert.equal(parseAmountInput("5,000.50"), 5000.5);
  assert.equal(parseAmountInput("$1,000"), 1000);
  assert.equal(parseAmountInput("₦12,500,000"), 12500000);
  assert.equal(parseAmountInput("0.0000001"), 0.0000001);
  assert.equal(parseAmountInput("5 USDC"), 5);
  assert.equal(parseAmountInput("20000 naira"), 20000);
  assert.equal(parseAmountInput(42), 42);
});

test("French-style amounts", () => {
  assert.equal(parseAmountInput("5,50"), 5.5);
  assert.equal(parseAmountInput("5,5"), 5.5);
  assert.equal(parseAmountInput("5 000,50"), 5000.5);
  assert.equal(parseAmountInput("5\u202f000,50"), 5000.5);
  assert.equal(parseAmountInput("5\u00a0000"), 5000);
  assert.equal(parseAmountInput("5.000,50"), 5000.5);
  assert.equal(parseAmountInput("1.000.000"), 1000000);
  assert.equal(parseAmountInput("20 000 ₦"), 20000);
});

test("a single dot is always a decimal point, the form the agent is told to use", () => {
  assert.equal(parseAmountInput("1.250"), 1.25);
  assert.equal(parseAmountInput("0.001 ETH"), 0.001);
});

test("k and m shorthand", () => {
  assert.equal(parseAmountInput("50k"), 50000);
  assert.equal(parseAmountInput("50K NGN"), 50000);
  assert.equal(parseAmountInput("1.5m"), 1500000);
  assert.equal(parseAmountInput("2,5k"), 2500);
  // "m" inside a word is not a multiplier.
  assert.equal(parseAmountInput("5 min"), 5);
});

test("ambiguous or invalid input is rejected, never guessed", () => {
  assert.equal(parseAmountInput("0,500"), null);
  assert.equal(parseAmountInput("1,5000"), null);
  assert.equal(parseAmountInput("1.000,000.5"), null);
  assert.equal(parseAmountInput("1.2.3"), null);
  assert.equal(parseAmountInput("5 10"), null);
  assert.equal(parseAmountInput("abc"), null);
  assert.equal(parseAmountInput(""), null);
  assert.equal(parseAmountInput(undefined), null);
  assert.equal(parseAmountInput(-5), null);
  assert.equal(parseAmountInput(Number.NaN), null);
});

test("normalized text keeps the digits as written, for tools that pass amounts on as strings", () => {
  assert.equal(normalizeAmount("5 000,50"), "5000.50");
  assert.equal(normalizeAmount("0.0000001"), "0.0000001");
  assert.equal(normalizeAmount("1,000"), "1000");
  assert.equal(normalizeAmount("50k"), "50000");
});
