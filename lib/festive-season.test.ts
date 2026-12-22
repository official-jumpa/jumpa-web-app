import assert from "node:assert/strict";
import { test } from "node:test";
import { festivePhase } from "./festive-season";

test("December is Christmas", () => {
  assert.equal(festivePhase(new Date("2026-12-01T12:00:00Z")), "christmas");
  assert.equal(festivePhase(new Date("2026-12-25T12:00:00Z")), "christmas");
  assert.equal(festivePhase(new Date("2026-12-31T12:00:00Z")), "christmas");
});

test("1 and 2 January are New Year", () => {
  assert.equal(festivePhase(new Date("2027-01-01T12:00:00Z")), "new-year");
  assert.equal(festivePhase(new Date("2027-01-02T12:00:00Z")), "new-year");
});

test("outside the season there is no phase", () => {
  assert.equal(festivePhase(new Date("2026-11-30T12:00:00Z")), null);
  assert.equal(festivePhase(new Date("2027-01-03T12:00:00Z")), null);
  assert.equal(festivePhase(new Date("2026-07-15T12:00:00Z")), null);
});

test("days turn over at Lagos midnight, not UTC midnight", () => {
  // 23:30 UTC is already 00:30 the next day in Lagos (UTC+1).
  assert.equal(festivePhase(new Date("2026-11-30T23:30:00Z")), "christmas");
  assert.equal(festivePhase(new Date("2026-12-31T23:30:00Z")), "new-year");
  assert.equal(festivePhase(new Date("2027-01-02T23:30:00Z")), null);
  // 22:59 UTC on 30 Nov is still 23:59 on 30 Nov in Lagos.
  assert.equal(festivePhase(new Date("2026-11-30T22:59:00Z")), null);
});
