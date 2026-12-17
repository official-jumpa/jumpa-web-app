import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { COUNTRY_FLAGS } from "./flags";
import {
  findPhoneCountry,
  formatPhone,
  PHONE_COUNTRIES,
  type PhoneCountry,
  searchPhoneCountries,
  splitDialCode,
  toE164,
} from "./phone-countries";

const get = (code: string) => findPhoneCountry(code) as PhoneCountry;

describe("toE164", () => {
  const cases: [code: string, typed: string, stored: string | null][] = [
    ["NG", "8012345678", "+2348012345678"],
    ["NG", "0801 234 5678", "+2348012345678"],
    ["NG", "2348012345678", "+2348012345678"],
    ["NG", "+234 801 234 5678", "+2348012345678"],
    ["NG", "801234", null],
    ["GH", "24 123 4567", "+233241234567"],
    ["GH", "024 123 4567", "+233241234567"],
    ["GH", "233241234567", "+233241234567"],
    ["GH", "2412345678901", null],
    // Ivorian numbers begin with a 0 that is part of the number.
    ["CI", "07 01 02 03 04", "+2250701020304"],
    // 55 is also a Brazilian area code.
    ["BR", "55 99999 9999", "+5555999999999"],
    ["FR", "33612345678", "+33612345678"],
    ["NG", "+44 7911 123456", "+447911123456"],
    ["NG", "0044 7911 123456", "+447911123456"],
    ["NG", "+44", null],
    ["NG", "", null],
  ];
  for (const [code, typed, stored] of cases) {
    test(`${code} "${typed}" → ${stored}`, () => {
      assert.equal(toE164(typed, get(code)), stored);
    });
  }
});

test("splitDialCode follows a pasted number to its country", () => {
  assert.deepEqual(splitDialCode("+233 24 123 4567"), {
    country: get("GH"),
    local: "241234567",
  });
  assert.equal(splitDialCode("+447911123456"), null);
  assert.equal(splitDialCode("0241234567"), null);
});

test("no dial code is the start of another, so a match while typing is final", () => {
  for (const a of PHONE_COUNTRIES) {
    for (const b of PHONE_COUNTRIES) {
      assert.ok(a === b || !b.dialCode.startsWith(a.dialCode));
    }
  }
});

test("formatPhone groups the numbers we know how to group", () => {
  assert.equal(formatPhone("+2348012345678"), "+234 801 234 5678");
  assert.equal(formatPhone("+233241234567"), "+233 24 123 4567");
  assert.equal(formatPhone("+33612345678"), "+33 612345678");
  assert.equal(formatPhone("+447911123456"), "+447911123456");
});

test("search matches names without accents, and dial codes", () => {
  const codes = (query: string) =>
    searchPhoneCountries(query).map(({ code }) => code);
  assert.deepEqual(codes("gha"), ["GH"]);
  assert.deepEqual(codes("cote d'iv"), ["CI"]);
  assert.deepEqual(codes("+233"), ["GH"]);
  assert.equal(codes("  ").length, PHONE_COUNTRIES.length);
  assert.deepEqual(codes("wakanda"), []);
});

test("every listed country has a flag", () => {
  for (const { code } of PHONE_COUNTRIES) assert.ok(COUNTRY_FLAGS[code], code);
});
