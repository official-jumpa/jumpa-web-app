import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isDisposableEmail } from "@/lib/utils/disposable-email";

describe("isDisposableEmail", () => {
  test("blocks known disposable and rotating temp-mail domains", () => {
    const blocked = [
      "amira@yopmail.com",
      "vexisem885@matzava.com",
      "nasev91437@newglen.com",
      "lkvmzdgyx5@bwmyga.com",
      "tzkxd3kgk4@ruutukf.com",
      "gccyf75@tanpony.com",
      "julieseda6272@euploading.com",
      "feranmi2@mail4.uk",
      "foo@mailinator.com",
      "test@sub.yopmail.com",
      "  USER@GUERRILLAMAIL.COM  ",
    ];
    for (const email of blocked) {
      assert.equal(isDisposableEmail(email), true, `Expected ${email} to be blocked`);
    }
  });

  test("allows legitimate consumer and custom domains", () => {
    const allowed = [
      "ada@gmail.com",
      "ada@yahoo.com",
      "ada@outlook.com",
      "ada@icloud.com",
      "ada@proton.me",
      "founder@usejumpa.com",
      "student@unilag.edu.ng",
    ];
    for (const email of allowed) {
      assert.equal(isDisposableEmail(email), false, `Expected ${email} to be allowed`);
    }
  });
});
