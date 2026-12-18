import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  JUMPA_SEND_ASSETS,
  type JumpaRecipient,
  networkChoices,
  onNetwork,
  type SendAsset,
  sendNetworksFor,
} from "./jumpa-send";
import { formatStatementAddress, STATEMENT_ADDRESS_MAX } from "./statements";
import { NETWORK_CONFIGS } from "./transfer";

const asset = (code: string) =>
  JUMPA_SEND_ASSETS.find((a) => a.code === code) as SendAsset;

const recipient = (addresses: JumpaRecipient["addresses"]): JumpaRecipient => ({
  name: "Test User",
  tag: "test",
  image: null,
  addresses,
});

const names = (token: string) => sendNetworksFor(token).map((n) => n.name);

describe("send networks", () => {
  test("each coin lists the networks it can move on", () => {
    assert.deepEqual(names("USDC"), ["Stellar", "Solana", "Base", "Ethereum"]);
    assert.deepEqual(names("USDT"), ["Solana", "Tron", "Ethereum"]);
    assert.deepEqual(names("ETH"), ["Base", "Ethereum"]);
    assert.deepEqual(names("XLM"), ["Stellar"]);
    assert.deepEqual(names("SOL"), ["Solana"]);
  });

  test("never offers a testnet or a network the send route would refuse", () => {
    for (const token of ["USDC", "USDT", "ETH", "XLM", "SOL"]) {
      for (const option of sendNetworksFor(token)) {
        const config = NETWORK_CONFIGS[option.network];
        assert.equal(config.network, "mainnet");
        assert.ok(config.assets.includes(token));
        assert.equal(config.chain, option.chain);
      }
    }
  });

  test("every listed asset starts on a network it can be sent on", () => {
    for (const a of JUMPA_SEND_ASSETS) {
      assert.ok(
        sendNetworksFor(a.token).some(
          (n) => n.network === a.network && n.chain === a.chain,
        ),
        a.code,
      );
    }
  });
});

describe("network choices", () => {
  test("fiat has nothing to choose: it settles on Stellar", () => {
    assert.deepEqual(networkChoices(asset("NGN")), []);
    assert.deepEqual(networkChoices(asset("USD"), recipient({})), []);
  });

  test("only networks the recipient has an address on", () => {
    const limited = recipient({ stellar: "G...", solana: "So1..." });
    assert.deepEqual(
      networkChoices(asset("USDC"), limited).map((n) => n.chain),
      ["stellar", "solana"],
    );
    assert.deepEqual(
      networkChoices(asset("USDT"), limited).map((n) => n.chain),
      ["solana"],
    );
    assert.deepEqual(networkChoices(asset("ETH"), limited), []);
  });

  test("without a recipient every network is offered", () => {
    assert.equal(networkChoices(asset("USDC")).length, 4);
  });
});

describe("onNetwork", () => {
  test("moves the coin and leaves the table row alone", () => {
    const usdc = asset("USDC");
    const base = sendNetworksFor("USDC").find((n) => n.chain === "base");
    assert.ok(base);
    const moved = onNetwork(usdc, base);
    assert.equal(moved.network, "Base");
    assert.equal(moved.chain, "base");
    assert.equal(moved.code, "USDC");
    assert.equal(usdc.network, "Stellar Mainnet");
  });
});

describe("statement address", () => {
  test("joins the parts a KYC record has", () => {
    assert.equal(
      formatStatementAddress({
        street: " 12 Adeola Odeku Street ",
        city: "Victoria Island",
        state: "Lagos",
        postalCode: null,
      }),
      "12 Adeola Odeku Street, Victoria Island, Lagos",
    );
  });

  test("empty when there is nothing to print", () => {
    assert.equal(formatStatementAddress(null), "");
    assert.equal(formatStatementAddress(undefined), "");
    assert.equal(formatStatementAddress({ street: "  ", city: null }), "");
  });

  test("never longer than the statement accepts", () => {
    const long = formatStatementAddress({ street: "x".repeat(400) });
    assert.equal(long.length, STATEMENT_ADDRESS_MAX);
  });
});
