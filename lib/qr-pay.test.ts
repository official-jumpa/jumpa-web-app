import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildJumpaPayQr, parseQrPayload } from "./qr-pay";

/** A code laid out like the ones bank apps show; the values are made up. */
const nqr = (id: string, scheme = "NG.COM.NIBSSPLC.QR") => {
  const field = (tag: string, value: string) =>
    `${tag}${String(value.length).padStart(2, "0")}${value}`;
  return [
    field("00", "01"),
    field("01", "11"),
    field("15", "4434056600000000****M0000123456"),
    field("26", field("00", scheme) + field("01", id)),
    field("52", "0000"),
    field("53", "566"),
    field("58", "NG"),
    field("59", "OPay Digital Services"),
    field("60", "Nigeria"),
    field("63", "0000"),
  ].join("");
};

describe("QR Pay payload encode/decode", () => {
  test("encodes and decodes a tag-only Jumpa Pay QR", () => {
    const qr = buildJumpaPayQr({ tag: "@ademola.jumpa" });
    assert.equal(qr, "https://usejumpa.com/send/qr?tag=ademola.jumpa");
    assert.deepEqual(parseQrPayload(qr), {
      kind: "jumpa",
      tag: "ademola.jumpa",
      handle: "@ademola.jumpa",
    });
  });

  test("encodes and decodes a Jumpa Pay QR with amount and currency", () => {
    const qr = buildJumpaPayQr({ tag: "barry.jumpa", amount: "5000", currency: "ngn" });
    assert.deepEqual(parseQrPayload(qr), {
      kind: "jumpa",
      tag: "barry.jumpa",
      handle: "@barry.jumpa",
      amount: "5000",
      currency: "NGN",
    });
  });

  test("decodes bare @tag.jumpa and tag.jumpa strings", () => {
    assert.deepEqual(parseQrPayload("martins.jumpa"), {
      kind: "jumpa",
      tag: "martins.jumpa",
      handle: "@martins.jumpa",
    });
    assert.deepEqual(parseQrPayload("@barry.jumpa"), {
      kind: "jumpa",
      tag: "barry.jumpa",
      handle: "@barry.jumpa",
    });
  });

  test("decodes Stellar and EVM crypto wallet URIs and bare addresses", () => {
    const stellar = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
    assert.deepEqual(parseQrPayload(`stellar:${stellar}`), {
      kind: "wallet",
      address: stellar,
    });
    const evm = "0x71C7656EC7ab88b098defB751B7401B5f6d8976F";
    assert.deepEqual(parseQrPayload(evm), {
      kind: "wallet",
      address: evm,
    });
  });

  test("returns unknown for unrelated text", () => {
    assert.deepEqual(parseQrPayload("hello world"), {
      kind: "unknown",
      raw: "hello world",
    });
  });

  test("reads a bank account number, bare or beside other text", () => {
    for (const raw of [
      "9165108840",
      "Barry Allen 9165108840",
      "Moniepoint\nAccount: 9165108840",
    ]) {
      assert.deepEqual(parseQrPayload(raw), {
        kind: "bank",
        accountNumber: "9165108840",
      });
    }
  });

  test("reads the account number and bank out of a Nigerian bank QR (NQR)", () => {
    assert.deepEqual(parseQrPayload(nqr("A9165108840")), {
      kind: "bank",
      accountNumber: "9165108840",
      issuer: "OPay Digital Services",
    });
  });

  test("never takes a merchant number or another country's code for an account", () => {
    for (const raw of [
      nqr("M0000123456"),
      nqr("S0000123456"),
      nqr("A9165108840", "COM.EXAMPLE.QR.ABC"),
      "000201",
      "0002010102112699",
    ]) {
      assert.equal(parseQrPayload(raw).kind, "unknown", raw);
    }
  });

  test("never takes a link, a phone number or an unclear code for an account", () => {
    for (const raw of [
      "https://example.com/pay/9165108840",
      "tel:+2348012345678",
      "tel:8012345678",
      "BEGIN:VCARD\nTEL:8012345678\nEND:VCARD",
      "08012345678",
      "9165108840 or 9165108841",
    ]) {
      assert.equal(parseQrPayload(raw).kind, "unknown", raw);
    }
  });
});
