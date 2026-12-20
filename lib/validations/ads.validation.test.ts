import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { adEventSchema } from "./ads.validation";

describe("adEventSchema", () => {
  test("accepts an impression", () => {
    assert.equal(
      adEventSchema.safeParse({ adId: "profile_limits", action: "impression" })
        .success,
      true,
    );
  });

  test("accepts a click with an internal path", () => {
    assert.equal(
      adEventSchema.safeParse({
        adId: "profile_limits",
        action: "cta_click",
        ctaHref: "/profile?view=edit",
      }).success,
      true,
    );
  });

  test("rejects external or protocol-relative hrefs", () => {
    for (const ctaHref of ["https://evil.example", "//evil.example"]) {
      assert.equal(
        adEventSchema.safeParse({ adId: "savings", action: "cta_click", ctaHref })
          .success,
        false,
      );
    }
  });

  test("rejects unknown actions and malformed ad ids", () => {
    assert.equal(
      adEventSchema.safeParse({ adId: "savings", action: "hover" }).success,
      false,
    );
    assert.equal(
      adEventSchema.safeParse({ adId: "Bad Id!", action: "dismiss" }).success,
      false,
    );
  });
});
