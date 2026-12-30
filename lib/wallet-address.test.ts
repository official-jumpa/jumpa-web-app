import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addressError,
  EMPTY_CRYPTO_FORM,
  networkForChain,
  networksForAddress,
  withAddress,
  withSendAsset,
} from "./wallet-address";

const TRON = `T${"a".repeat(33)}`;
const STELLAR = `G${"A".repeat(55)}`;
const EVM = `0x${"a".repeat(40)}`;
const SOLANA = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

test("an address names the networks it can belong to", () => {
  assert.deepEqual(networksForAddress(TRON), ["Tron"]);
  assert.deepEqual(networksForAddress(EVM), ["Base", "Ethereum"]);
  assert.deepEqual(networksForAddress(SOLANA), ["Solana"]);
  assert.deepEqual(networksForAddress(STELLAR), [
    "Stellar Mainnet",
    "Stellar Testnet",
  ]);
  assert.deepEqual(networksForAddress("nonsense"), []);
});

test("a Solana address may start with the letters Tron and Stellar use", () => {
  assert.deepEqual(networksForAddress(`T${SOLANA.slice(1)}`), ["Solana"]);
  assert.deepEqual(networksForAddress(`G${SOLANA.slice(1)}`), ["Solana"]);
});

test("pasting an address moves to a network that carries the asset", () => {
  const evm = withAddress(EMPTY_CRYPTO_FORM, EVM);
  assert.equal(evm.network, "Ethereum");
  assert.equal(evm.asset, "USDT");

  const stellar = withAddress(EMPTY_CRYPTO_FORM, STELLAR);
  assert.equal(stellar.network, "Stellar Mainnet");
  assert.equal(stellar.asset, "XLM");

  const same = withAddress(
    { ...EMPTY_CRYPTO_FORM, network: "Base", asset: "ETH" },
    EVM,
  );
  assert.equal(same.network, "Base");
  assert.equal(same.asset, "ETH");
});

test("picking an asset keeps the network, or one the address fits", () => {
  assert.equal(withSendAsset(EMPTY_CRYPTO_FORM, "TRX").network, "Tron");
  assert.equal(
    withSendAsset(EMPTY_CRYPTO_FORM, "XLM").network,
    "Stellar Mainnet",
  );
  const solana = {
    ...EMPTY_CRYPTO_FORM,
    address: SOLANA,
    network: "Solana",
    asset: "SOL",
  };
  assert.equal(withSendAsset(solana, "USDC").network, "Solana");
});

test("saved recipients name their chain in capitals", () => {
  assert.equal(networkForChain("TRON"), "Tron");
  assert.equal(networkForChain("ETH"), "Ethereum");
  assert.equal(networkForChain("STELLAR"), "Stellar Mainnet");
  assert.equal(networkForChain("DOGE"), undefined);
});

test("an address is checked against the network it is going to", () => {
  assert.equal(addressError(TRON, "Tron"), undefined);
  assert.equal(addressError(` ${TRON} `, "Tron"), undefined);
  assert.equal(addressError(TRON, "Ethereum"), "Invalid EVM address");
  assert.match(addressError("", "Tron") ?? "", /Enter the wallet address/);
  assert.match(addressError("T a", "Tron") ?? "", /spaces/);
});
