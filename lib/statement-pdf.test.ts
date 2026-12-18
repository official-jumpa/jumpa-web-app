import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StatementData } from "@/lib/functions/statementFunctions";
import { generateStatementPdf } from "@/lib/statement-pdf";

// Run from the repo root: the fonts and logos are read from `public/`.
const STATEMENT: StatementData = {
  statementId: "stmt2026597340CCOMDU",
  generatedAt: "18 Dec 2026, 12:47:09",
  period: { from: "18 Nov 2026", to: "18 Dec 2026" },
  currency: "all",
  accountHolder: {
    name: "Ada Okonkwo",
    email: "ada@example.com",
    jumpaTag: "ada",
    country: "Nigeria",
    primaryCurrency: "NGN",
  },
  summaries: [
    {
      currency: "NGN",
      totalInflow: 150000,
      totalOutflow: 0,
      netMovement: 150000,
      count: 1,
    },
  ],
  summary: {
    totalInflow: 150000,
    totalOutflow: 0,
    netMovement: 150000,
    transactionCount: 1,
    creditCount: 1,
    debitCount: 0,
    cryptoPurchased: 0,
    cryptoSold: 0,
  },
  assetActivity: [],
  transactions: [
    {
      id: "tx_1",
      displayId: "JMP1",
      date: "20 Nov 2026, 08:53:56",
      timestamp: 0,
      description: "Deposit from Example Bank",
      subtitle: "ADA OKONKWO",
      type: "DEPOSIT",
      formattedType: "Deposit",
      direction: "inflow",
      debit: "",
      credit: "₦150,000.00",
      amount: "+₦150,000.00",
      rawAmount: 150000,
      token: "NGN",
      fee: 0,
      status: "CONFIRMED",
      reference: "6941F0A2B3C4D5E6F7A8B900",
    },
  ],
};

const images = (pdf: Buffer) =>
  pdf.toString("latin1").split("/Subtype /Image").length - 1;

describe("generateStatementPdf", () => {
  it("builds a complete PDF on the server", async () => {
    const pdf = await generateStatementPdf(STATEMENT);
    const text = pdf.toString("latin1");
    assert.ok(text.startsWith("%PDF-"));
    assert.ok(text.trimEnd().endsWith("%%EOF"));
  });

  it("embeds Verdana, the font that carries the naira sign", async () => {
    const pdf = await generateStatementPdf(STATEMENT);
    assert.ok(pdf.toString("latin1").includes("Verdana"));
  });

  it("draws a mark for every coin in the asset table", async () => {
    const plain = await generateStatementPdf(STATEMENT);
    const withCoins = await generateStatementPdf({
      ...STATEMENT,
      assetActivity: [
        {
          token: "USDC",
          date: "02 Dec 2026, 09:14:22",
          bought: 50,
          sold: 0,
          rate: 1500,
        },
        {
          token: "USDT",
          date: "10 Dec 2026, 16:40:03",
          bought: 0,
          sold: 15,
          rate: 1498.5,
        },
      ],
    });
    // The wordmark is on both; each coin adds at least its own picture.
    assert.ok(images(plain) >= 1);
    assert.ok(images(withCoins) - images(plain) >= 2);
  });
});
