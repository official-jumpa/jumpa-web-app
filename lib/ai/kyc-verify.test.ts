import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  evaluateGeminiKycVerdict,
  parseGeminiKycResponse,
} from "@/lib/ai/kyc-verify";

describe("Gemini KYC OCR & facial-match evaluation", () => {
  test("approves valid NIN document with >=80% facial match and extracts full details", () => {
    const raw = `\`\`\`json
    {
      "isValidDocument": true,
      "documentTypeDetected": "nin",
      "tamperingDetected": false,
      "tamperSignals": [],
      "extracted": {
        "idNumber": "1234 567 8901",
        "firstName": "ADA",
        "middleName": "NGOZI",
        "lastName": "OKAFOR",
        "fullName": "ADA NGOZI OKAFOR",
        "dateOfBirth": "1998-06-15",
        "gender": "f",
        "nationality": "NG",
        "address": "12 Broad Street, Lagos"
      },
      "facialMatch": { "match": true, "confidence": 88 },
      "reason": "Clear NIN slip and strong facial match."
    }
    \`\`\``;

    const parsed = parseGeminiKycResponse(raw);
    assert.ok(parsed);
    const result = evaluateGeminiKycVerdict(parsed, {
      submittedIdNumber: "12345678901",
      minFaceMatch: 80,
    });

    assert.equal(result.approved, true);
    assert.equal(result.facialMatchConfidence, 88);
    assert.equal(result.details?.fullName, "ADA NGOZI OKAFOR");
    assert.equal(result.details?.dateOfBirth, "1998-06-15");
    assert.equal(result.details?.facialMatchConfidence, 88);
  });

  test("rejects when facial match confidence is below 80%", () => {
    const parsed = parseGeminiKycResponse(
      JSON.stringify({
        isValidDocument: true,
        documentTypeDetected: "nin",
        tamperingDetected: false,
        tamperSignals: [],
        extracted: {
          idNumber: "12345678901",
          firstName: "ADA",
          lastName: "OKAFOR",
          fullName: "ADA OKAFOR",
          dateOfBirth: "1998-06-15",
          gender: "f",
          nationality: "NG",
          address: null,
        },
        facialMatch: { match: true, confidence: 79 },
        reason: "Moderate similarity.",
      }),
    );
    assert.ok(parsed);
    const result = evaluateGeminiKycVerdict(parsed, {
      submittedIdNumber: "12345678901",
      minFaceMatch: 80,
    });

    assert.equal(result.approved, false);
    assert.match(result.reason, /facial_match_below_threshold/);
  });

  test("rejects when submitted ID number does not match OCR ID number", () => {
    const parsed = parseGeminiKycResponse(
      JSON.stringify({
        isValidDocument: true,
        documentTypeDetected: "nin",
        tamperingDetected: false,
        tamperSignals: [],
        extracted: {
          idNumber: "99999999999",
          firstName: "ADA",
          lastName: "OKAFOR",
          fullName: "ADA OKAFOR",
          dateOfBirth: "1998-06-15",
          gender: "f",
          nationality: "NG",
          address: null,
        },
        facialMatch: { match: true, confidence: 92 },
        reason: "Clear match.",
      }),
    );
    assert.ok(parsed);
    const result = evaluateGeminiKycVerdict(parsed, {
      submittedIdNumber: "12345678901",
      minFaceMatch: 80,
    });

    assert.equal(result.approved, false);
    assert.match(result.reason, /id_number_mismatch/);
  });

  test("rejects tampered documents and unparseable responses", () => {
    assert.equal(parseGeminiKycResponse("not valid json"), null);

    const parsed = parseGeminiKycResponse(
      JSON.stringify({
        isValidDocument: true,
        documentTypeDetected: "nin",
        tamperingDetected: true,
        tamperSignals: ["edited font on ID number"],
        extracted: {
          idNumber: "12345678901",
          fullName: "ADA OKAFOR",
          dateOfBirth: "1998-06-15",
        },
        facialMatch: { match: true, confidence: 95 },
        reason: "Text overlay artifacts detected.",
      }),
    );
    assert.ok(parsed);
    const result = evaluateGeminiKycVerdict(parsed, {
      submittedIdNumber: "12345678901",
      minFaceMatch: 80,
    });
    assert.equal(result.approved, false);
    assert.match(result.reason, /tampering_detected/);
  });
});
