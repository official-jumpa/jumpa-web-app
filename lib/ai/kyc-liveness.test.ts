import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateLivenessVerdict,
  parseLivenessAiResponse,
} from "./kyc-liveness";

describe("KYC AI liveness verdict parsing & evaluation", () => {
  it("parses strict JSON and fenced JSON responses", () => {
    const raw = `\`\`\`json
    {
      "live": true,
      "samePerson": true,
      "blinkDetected": true,
      "turnMatched": true,
      "spoofDetected": false,
      "spoofSignals": [],
      "confidence": 0.94,
      "reason": "Consistent real face across all 4 frames."
    }
    \`\`\``;

    const parsed = parseLivenessAiResponse(raw);
    assert.ok(parsed);
    assert.equal(parsed.live, true);
    assert.equal(parsed.confidence, 0.94);

    const evaluated = evaluateLivenessVerdict(parsed, 0.8);
    assert.equal(evaluated.passed, true);
  });

  it("rejects spoofed screen/photo captures even if other flags are true", () => {
    const evaluated = evaluateLivenessVerdict(
      {
        live: true,
        samePerson: true,
        blinkDetected: true,
        turnMatched: true,
        spoofDetected: true,
        spoofSignals: ["phone_bezel", "moire_pattern"],
        confidence: 0.95,
        reason: "Detected phone screen bezel and moire pattern.",
      },
      0.8,
    );
    assert.equal(evaluated.passed, false);
    assert.match(evaluated.userMessage, /photos and screens are not allowed/i);
  });

  it("rejects missing blink, missing head turn, different person, or low confidence", () => {
    const noBlink = evaluateLivenessVerdict(
      {
        live: true,
        samePerson: true,
        blinkDetected: false,
        turnMatched: true,
        spoofDetected: false,
        spoofSignals: [],
        confidence: 0.9,
        reason: "Eyes stayed open in frame 2.",
      },
      0.8,
    );
    assert.equal(noBlink.passed, false);
    assert.match(noBlink.userMessage, /blink/i);

    const noTurn = evaluateLivenessVerdict(
      {
        live: true,
        samePerson: true,
        blinkDetected: true,
        turnMatched: false,
        spoofDetected: false,
        spoofSignals: [],
        confidence: 0.9,
        reason: "Head did not turn in frame 3.",
      },
      0.8,
    );
    assert.equal(noTurn.passed, false);
    assert.match(noTurn.userMessage, /turn your head/i);

    const lowConf = evaluateLivenessVerdict(
      {
        live: true,
        samePerson: true,
        blinkDetected: true,
        turnMatched: true,
        spoofDetected: false,
        spoofSignals: [],
        confidence: 0.62,
        reason: "Too dark to confirm.",
      },
      0.8,
    );
    assert.equal(lowConf.passed, false);
  });

  it("returns null for unparseable garbage responses (fail-closed)", () => {
    assert.equal(parseLivenessAiResponse("Sorry I cannot evaluate this."), null);
    assert.equal(parseLivenessAiResponse(""), null);
  });
});
