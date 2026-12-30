import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { verifyJumpaRecipient } from "./jumpa-recipient";

const realFetch = globalThis.fetch;

/** Answers the lookup with these tags, as the server would. */
const lookupFinds = (...tags: string[]) => {
  globalThis.fetch = async () =>
    Response.json({
      success: true,
      data: tags.map((tag) => ({ id: tag, name: tag, tag, image: null })),
    });
};

describe("who a scanned Jumpa code pays", () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test("the person with exactly that tag, wherever they are in the list", async () => {
    lookupFinds("adaobi", "ada");
    const state = await verifyJumpaRecipient({ tag: "ada.jumpa" }, "");
    assert.equal(state.status, "verified");
    assert.equal(state.status === "verified" && state.recipient.tag, "ada");
  });

  test("never someone with a similar tag", async () => {
    lookupFinds("adaobi", "adaeze");
    const state = await verifyJumpaRecipient({ tag: "ada.jumpa" }, "");
    assert.equal(state.status, "error");
  });

  test("never yourself", async () => {
    lookupFinds("ada");
    const state = await verifyJumpaRecipient({ tag: "ada.jumpa" }, "ada.jumpa");
    assert.equal(state.status, "error");
  });
});
