import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  getEditablePersonalFields,
  getPersonalDetailValues,
  hasMissingPersonalDetails,
  PERSONAL_DETAIL_FIELDS,
} from "./kyc";

const FULL_ADDRESS = {
  street: "14 Admiralty Way",
  city: "Lagos",
  state: "Lagos",
  postalCode: "106104",
};

/** A verified user the way the 2,118 existing ones look: provider biodata, no address. */
const verifiedNoAddress = {
  status: "approved",
  isCompleted: true,
  submittedDetails: null,
  details: { firstName: "Ada", lastName: "Obi", dateOfBirth: "1995-04-02" },
} as never;

describe("hasMissingPersonalDetails", () => {
  test("a missing record is incomplete", () => {
    assert.equal(hasMissingPersonalDetails(null), true);
    assert.equal(hasMissingPersonalDetails(undefined), true);
  });

  test("verified user with no address is incomplete", () => {
    assert.equal(hasMissingPersonalDetails(verifiedNoAddress), true);
  });

  test("whitespace-only values count as empty", () => {
    const record = {
      submittedDetails: {
        firstName: "  ",
        lastName: "Obi",
        dateOfBirth: "1995-04-02",
        address: FULL_ADDRESS,
      },
      details: null,
    } as never;
    assert.equal(hasMissingPersonalDetails(record), true);
  });

  test("complete once provider biodata and submitted address cover all 7", () => {
    const record = {
      status: "approved",
      isCompleted: true,
      submittedDetails: { address: FULL_ADDRESS },
      details: { firstName: "Ada", lastName: "Obi", dateOfBirth: "1995-04-02" },
    } as never;
    assert.equal(hasMissingPersonalDetails(record), false);
  });

  test("submitted values win over provider biodata", () => {
    const record = {
      submittedDetails: { firstName: "Adaeze" },
      details: { firstName: "Ada" },
    } as never;
    assert.equal(getPersonalDetailValues(record).firstName, "Adaeze");
  });
});

describe("getEditablePersonalFields", () => {
  test("verified user: only the empty fields are editable", () => {
    assert.deepEqual(getEditablePersonalFields(verifiedNoAddress), [
      "street",
      "city",
      "state",
      "postalCode",
    ]);
  });

  test("verified user missing a DOB can fill just that once", () => {
    const record = {
      status: "approved",
      isCompleted: true,
      submittedDetails: { address: FULL_ADDRESS },
      details: { firstName: "Ada", lastName: "Obi" },
    } as never;
    assert.deepEqual(getEditablePersonalFields(record), ["dateOfBirth"]);
  });

  test("verified and complete: everything is locked", () => {
    const record = {
      status: "approved",
      isCompleted: true,
      submittedDetails: { address: FULL_ADDRESS },
      details: { firstName: "Ada", lastName: "Obi", dateOfBirth: "1995-04-02" },
    } as never;
    assert.deepEqual(getEditablePersonalFields(record), []);
  });

  test("pending review locks everything", () => {
    const record = { status: "pending", submittedDetails: null, details: null } as never;
    assert.deepEqual(getEditablePersonalFields(record), []);
  });

  test("not verified: all 7 stay editable, with or without a record", () => {
    const all = [...PERSONAL_DETAIL_FIELDS];
    assert.deepEqual(getEditablePersonalFields(null), all);
    const inProgress = {
      status: "in_progress",
      submittedDetails: { firstName: "Ada" },
      details: null,
    } as never;
    assert.deepEqual(getEditablePersonalFields(inProgress), all);
  });
});
