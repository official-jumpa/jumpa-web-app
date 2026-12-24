import assert from "node:assert/strict";
import { test } from "node:test";
import { CARDS_TEXT } from "../cards";
import { saysAny } from "./index";

test("English intents read as before", () => {
  assert.ok(saysAny("transactional", "send 5000 to Tunde"));
  assert.ok(saysAny("lookup", "what's my balance"));
  assert.ok(saysAny("affirmative", "yes"));
  assert.ok(saysAny("affirmativeLead", "ok but change the bank"));
  assert.ok(saysAny("modifying", "change the bank"));
  assert.ok(!saysAny("transactional", "hello there"));
});

test("French intents, across conjugations and accents", () => {
  for (const text of [
    "envoie 5 000 nairas à Tunde",
    "je veux envoyer 20 USDC",
    "transférer 10 XLM",
    "échange 5 USDC contre XLM",
    "acheter des USDC",
    "dépose 20 000",
    "retirer 50k vers ma banque",
    "vends 5 USDC",
  ]) {
    assert.ok(saysAny("transactional", text), text);
  }
  assert.ok(saysAny("lookup", "quel est mon solde ?"));
  assert.ok(saysAny("lookup", "montre mon historique"));
  assert.ok(saysAny("bank", "vers ma banque"));
  assert.ok(saysAny("affirmative", "oui"));
  assert.ok(saysAny("affirmative", "D'accord !"));
  assert.ok(saysAny("affirmative", "d’accord"));
  assert.ok(saysAny("affirmative", "vas-y"));
  assert.ok(saysAny("affirmativeLead", "oui mais change la banque"));
  assert.ok(saysAny("modifying", "plutôt une autre banque"));
  assert.ok(!saysAny("affirmative", "oui mais change la banque"));
});

test("French words don't fire inside unrelated words", () => {
  assert.ok(!saysAny("lookup", "consolider"));
  assert.ok(!saysAny("affirmative", "okapi"));
});

test("Asking for another payout account, in either language", () => {
  for (const text of [
    CARDS_TEXT.en.offramp.changeReply,
    "send it to a different bank",
    CARDS_TEXT.fr.offramp.changeReply,
    "en fait, un autre compte",
    "vers une nouvelle banque",
    "je préfère un compte différent",
  ]) {
    assert.ok(saysAny("changePayoutAccount", text), text);
  }
  for (const text of [
    "Vendre mes USDC sur Solana",
    "échange 20 USDC sur mon compte",
    "0123456789 Kuda",
  ]) {
    assert.ok(!saysAny("changePayoutAccount", text), text);
  }
});
