import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStatementEmail, type StatementMail } from "@/lib/statement-email";
import { statementFileName } from "@/lib/statements";
import { statementEmailRequestSchema } from "@/lib/validations/statement.validation";

const MAIL: StatementMail = {
  to: "ada@example.com",
  name: "Ada Okonkwo",
  statementId: "stmt2026597340CCOMDU",
  kind: "fiat",
  period: { from: "18 Nov 2026", to: "18 Dec 2026" },
  generatedAt: "18 Dec 2026, 12:47:09",
};
const PDF = Buffer.from("%PDF-1.3 test");

describe("statementFileName", () => {
  it("drops the stmt prefix", () => {
    assert.equal(
      statementFileName("stmt2026597340CCOMDU"),
      "jumpa-statement-2026597340CCOMDU.pdf",
    );
  });

  it("still names a file when the reference is empty", () => {
    assert.equal(statementFileName(""), "jumpa-statement-export.pdf");
  });
});

describe("buildStatementEmail", () => {
  const email = buildStatementEmail(MAIL, PDF);

  it("goes to the given address with the period in the subject", () => {
    assert.equal(email.to, "ada@example.com");
    assert.equal(
      email.subject,
      "Your Jumpa account statement: 18 Nov 2026 - 18 Dec 2026",
    );
  });

  it("attaches the PDF untouched, as a download", () => {
    assert.equal(email.attachments?.length, 1);
    const [file] = email.attachments ?? [];
    assert.equal(file.filename, "jumpa-statement-2026597340CCOMDU.pdf");
    assert.equal(file.content_type, "application/pdf");
    assert.equal(file.content_id, undefined);
    assert.deepEqual(Buffer.from(file.content, "base64"), PDF);
  });

  it("says what is attached", () => {
    const html = email.html ?? "";
    for (const text of [
      "Hi Ada,",
      "Fiat (NGN)",
      "18 Nov 2026 - 18 Dec 2026",
      "18 Dec 2026, 12:47:09",
      "Reference stmt2026597340CCOMDU",
    ]) {
      assert.ok(html.includes(text), `missing "${text}"`);
    }
  });

  it("cannot be sent twice for one statement", () => {
    assert.equal(email.idempotency_key, "stmt2026597340CCOMDU");
  });

  it("escapes the account name", () => {
    const html =
      buildStatementEmail(
        { ...MAIL, name: "<img src=x onerror=alert(1)> Doe" },
        PDF,
      ).html ?? "";
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("Hi &lt;img,"));
  });

  it("greets a nameless account plainly", () => {
    const html = buildStatementEmail({ ...MAIL, name: "  " }, PDF).html ?? "";
    assert.ok(html.includes(">Hi,<"));
  });
});

describe("statementEmailRequestSchema", () => {
  const request = { from: "2026-11-18", to: "2026-12-18", currency: "all" };

  it("refuses a request without the PIN", () => {
    const result = statementEmailRequestSchema.safeParse(request);
    assert.equal(result.success, false);
    assert.equal(
      result.error?.issues[0]?.message,
      "Transaction PIN is required",
    );
  });

  it("accepts the same request with it", () => {
    assert.equal(
      statementEmailRequestSchema.safeParse({ ...request, pin: "1234" })
        .success,
      true,
    );
  });

  it("keeps the three-month limit", () => {
    const result = statementEmailRequestSchema.safeParse({
      ...request,
      from: "2026-06-01",
      pin: "1234",
    });
    assert.equal(result.success, false);
  });
});
