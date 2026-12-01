import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { checkMinimumKycAge } from "@/lib/functions/kycFunctions";

describe("checkMinimumKycAge", () => {
  const refNow = new Date("2026-12-01T12:00:00.000Z");

  test("rejects users under 18 across ISO and DD/MM/YYYY formats", () => {
    assert.deepEqual(checkMinimumKycAge("2009-03-15", refNow), {
      underAge: true,
      age: 17,
    });
    assert.deepEqual(checkMinimumKycAge("2008-12-02", refNow), {
      underAge: true,
      age: 17,
    });
    assert.deepEqual(checkMinimumKycAge("02/12/2008", refNow), {
      underAge: true,
      age: 17,
    });
    assert.deepEqual(checkMinimumKycAge("15-05-2010", refNow), {
      underAge: true,
      age: 16,
    });
  });

  test("allows users 18 and older (including exact 18th birthday)", () => {
    assert.deepEqual(checkMinimumKycAge("2008-12-01", refNow), {
      underAge: false,
      age: 18,
    });
    assert.deepEqual(checkMinimumKycAge("2000-01-10T00:00:00Z", refNow), {
      underAge: false,
      age: 26,
    });
    assert.deepEqual(checkMinimumKycAge("01/12/2008", refNow), {
      underAge: false,
      age: 18,
    });
  });

  test("does not false-reject when dateOfBirth is missing or invalid", () => {
    assert.deepEqual(checkMinimumKycAge(null, refNow), {
      underAge: false,
      age: null,
    });
    assert.deepEqual(checkMinimumKycAge("", refNow), {
      underAge: false,
      age: null,
    });
  });
});
