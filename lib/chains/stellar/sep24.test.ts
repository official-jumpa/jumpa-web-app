import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  authenticateSep10,
  getSep24AnchorPresets,
  resolveAnchorConfig,
  resolvePresetByIdOrDomain,
  verifyAnchorWebhookSignature,
} from "./sep10";
import {
  getSep24Info,
  getSep24Transaction,
  initiateSep24Interactive,
  mapSep24StatusToLedgerStatus,
} from "./sep24";

describe("SEP-10 / SEP-24 unit tests", () => {
  it("returns configured anchor presets and resolves by id or hostname", () => {
    const presets = getSep24AnchorPresets();
    assert.ok(presets.some((p) => p.id === "anclap" && p.network === "mainnet"));
    assert.ok(
      presets.some(
        (p) => p.id === "moneygram" && p.requiresClientDomain === true,
      ),
    );
    assert.ok(
      presets.some((p) => p.id === "testanchor" && p.network === "testnet"),
    );

    const anclap = resolvePresetByIdOrDomain("anclap");
    assert.equal(anclap.domain, "api.anclap.com");

    const dynamic = resolvePresetByIdOrDomain("https://anchor.example.com/sep24");
    assert.equal(dynamic.id, "custom");
    assert.equal(dynamic.domain, "anchor.example.com");
  });

  it("verifies valid X-Stellar-Signature webhook with hostname and rejects replays/tampering", () => {
    const anchorKeypair = StellarSdk.Keypair.random();
    const rawBody = JSON.stringify({
      transaction: { id: "tx-123", status: "completed" },
    });
    const nowMs = 1_760_000_000_000;
    const tsSec = Math.floor(nowMs / 1000);
    const hostname = "usejumpa.com";

    // Valid signature with hostname
    const payload = `${tsSec}.${hostname}.${rawBody}`;
    const sig = Buffer.from(anchorKeypair.sign(Buffer.from(payload, "utf8"))).toString("base64");
    const header = `t=${tsSec}, s=${sig}`;

    assert.equal(
      verifyAnchorWebhookSignature({
        rawBody,
        signatureHeader: header,
        signingKey: anchorKeypair.publicKey(),
        callbackHostname: hostname,
        nowMs,
      }).valid,
      true,
    );

    // Tampered body fails
    assert.equal(
      verifyAnchorWebhookSignature({
        rawBody: rawBody.replace("completed", "error"),
        signatureHeader: header,
        signingKey: anchorKeypair.publicKey(),
        callbackHostname: hostname,
        nowMs,
      }).valid,
      false,
    );

    // Wrong signing key fails
    const otherKey = StellarSdk.Keypair.random();
    assert.equal(
      verifyAnchorWebhookSignature({
        rawBody,
        signatureHeader: header,
        signingKey: otherKey.publicKey(),
        callbackHostname: hostname,
        nowMs,
      }).valid,
      false,
    );

    // Replay outside 5-minute window fails
    const expiredCheck = verifyAnchorWebhookSignature({
      rawBody,
      signatureHeader: header,
      signingKey: anchorKeypair.publicKey(),
      callbackHostname: hostname,
      nowMs: nowMs + 301_000,
    });
    assert.equal(expiredCheck.valid, false);
    assert.match(expiredCheck.reason || "", /replay window/i);

    // Missing header fails
    assert.equal(
      verifyAnchorWebhookSignature({
        rawBody,
        signatureHeader: null,
        signingKey: anchorKeypair.publicKey(),
        nowMs,
      }).valid,
      false,
    );
  });

  it("verifies raw base64 Ed25519 X-Anchor-Signature format", () => {
    const anchorKeypair = StellarSdk.Keypair.random();
    const rawBody = JSON.stringify({ id: "tx-456", status: "pending_anchor" });
    const rawSig = Buffer.from(anchorKeypair.sign(Buffer.from(rawBody, "utf8"))).toString("base64");

    assert.equal(
      verifyAnchorWebhookSignature({
        rawBody,
        signatureHeader: rawSig,
        signingKey: anchorKeypair.publicKey(),
      }).valid,
      true,
    );
  });

  it("maps SEP-24 statuses to Jumpa ledger statuses", () => {
    assert.equal(mapSep24StatusToLedgerStatus("completed"), "CONFIRMED");
    assert.equal(mapSep24StatusToLedgerStatus("error"), "FAILED");
    assert.equal(mapSep24StatusToLedgerStatus("expired"), "FAILED");
    assert.equal(mapSep24StatusToLedgerStatus("refunded"), "CANCELLED");
    assert.equal(mapSep24StatusToLedgerStatus("incomplete"), "PENDING");
    assert.equal(
      mapSep24StatusToLedgerStatus("pending_user_transfer_start"),
      "PENDING",
    );
    assert.equal(mapSep24StatusToLedgerStatus("pending_anchor"), "PENDING");
  });
});

describe("SEP-10 / SEP-24 live anchor verification", () => {
  const runLive = process.env.RUN_LIVE_SEP24_TESTS === "1";

  it(
    "completes live Mainnet SEP-1 -> SEP-10 -> SEP-24 interactive flow on Anclap (api.anclap.com)",
    { skip: !runLive },
    async () => {
      const userKeypair = StellarSdk.Keypair.random();
      const config = await resolveAnchorConfig("api.anclap.com", {
        bypassCache: true,
      });
      assert.equal(config.network, "mainnet");
      assert.ok(config.webAuthEndpoint.startsWith("https://"));
      assert.ok(config.transferServerSep24.startsWith("https://"));

      const info = await getSep24Info(config.transferServerSep24);
      const depositAssets = Object.keys(info.deposit || {});
      assert.ok(depositAssets.length > 0, "Expected at least one deposit asset");

      const { token } = await authenticateSep10({
        domain: "api.anclap.com",
        userKeypair,
      });
      assert.ok(token.length > 50, "Expected valid SEP-10 JWT");

      const interactive = await initiateSep24Interactive({
        transferServerSep24: config.transferServerSep24,
        jwt: token,
        type: "deposit",
        assetCode: depositAssets[0],
        account: userKeypair.publicKey(),
        amount: "20",
      });
      assert.equal(interactive.type, "interactive_customer_info_needed");
      assert.ok(interactive.url.startsWith("https://"));
      assert.ok(interactive.id.length > 0);

      const tx = await getSep24Transaction({
        transferServerSep24: config.transferServerSep24,
        jwt: token,
        id: interactive.id,
      });
      assert.equal(tx.id, interactive.id);
      assert.ok(tx.status.length > 0);
    },
  );

  it(
    "completes live Testnet SEP-1 -> SEP-10 -> SEP-24 USDC flow on Stellar TestAnchor",
    { skip: !runLive },
    async () => {
      const userKeypair = StellarSdk.Keypair.random();
      const config = await resolveAnchorConfig("testanchor.stellar.org", {
        bypassCache: true,
      });
      assert.equal(config.network, "testnet");

      const { token } = await authenticateSep10({
        domain: "testanchor.stellar.org",
        userKeypair,
      });
      assert.ok(token.length > 50);

      const interactive = await initiateSep24Interactive({
        transferServerSep24: config.transferServerSep24,
        jwt: token,
        type: "deposit",
        assetCode: "USDC",
        account: userKeypair.publicKey(),
        amount: "5",
      });
      assert.equal(interactive.type, "interactive_customer_info_needed");
      assert.ok(interactive.url.startsWith("https://"));
      assert.ok(interactive.id.length > 0);

      const tx = await getSep24Transaction({
        transferServerSep24: config.transferServerSep24,
        jwt: token,
        id: interactive.id,
      });
      assert.equal(tx.id, interactive.id);
      assert.equal(tx.status, "incomplete");
    },
  );
});
