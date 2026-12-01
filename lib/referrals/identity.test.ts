import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  extractNameTokens,
  namesMatch,
  normalizeDob,
} from "@/lib/referrals/progress";

describe("referral cross-document identity matching", () => {
  test("normalizeDob handles ISO, timestamp, and DD/MM/YYYY formats", () => {
    assert.equal(normalizeDob("1995-04-12"), "1995-04-12");
    assert.equal(normalizeDob("1995-4-2T00:00:00.000Z"), "1995-04-02");
    assert.equal(normalizeDob("12/04/1995"), "1995-04-12");
    assert.equal(normalizeDob("12-04-1995"), "1995-04-12");
    assert.equal(normalizeDob("  "), null);
    assert.equal(normalizeDob(null), null);
  });

  test("extractNameTokens normalizes and sorts tokens", () => {
    assert.deepEqual(
      extractNameTokens({ fullName: "IDRIS BASHIR BALA" }),
      ["BALA", "BASHIR", "IDRIS"],
    );
    assert.deepEqual(
      extractNameTokens({ fullName: "IDRIS BALA BASHIR" }),
      ["BALA", "BASHIR", "IDRIS"],
    );
    assert.deepEqual(
      extractNameTokens({ firstName: "Idris", lastName: "Bala" }),
      ["BALA", "IDRIS"],
    );
  });

  test("namesMatch catches swapped order and omitted middle names across NIN vs Licence", () => {
    const nin = extractNameTokens({ fullName: "IDRIS BASHIR BALA" });
    const licenceSwapped = extractNameTokens({ fullName: "IDRIS BALA BASHIR" });
    const licenceNoMiddle = extractNameTokens({ fullName: "IDRIS BALA" });
    const differentPerson = extractNameTokens({ fullName: "IDRIS MUSA" });

    assert.equal(namesMatch(nin, licenceSwapped), true);
    assert.equal(namesMatch(nin, licenceNoMiddle), true);
    assert.equal(namesMatch(nin, differentPerson), false);
    assert.equal(namesMatch(["IDRIS"], nin), false);
  });
});
