import assert from "node:assert/strict";
import { test } from "node:test";
import { buildExportData } from "./exportData.js";

test("trade confidence is included in shared export rows and JSON data", () => {
  const data = buildExportData({
    journal: { _id: "journal-id", journalName: "Test", currency: "USD" },
    range: { label: "All time", preset: "all", from: null, to: null },
    trades: [{
      _id: "trade-id",
      date: new Date("2026-01-01T00:00:00.000Z"),
      assetName: "NIFTY",
      direction: "long",
      quantity: 1,
      entryPrice: 100,
      exitPrice: 110,
      confidence: 72,
    }],
  });

  assert.equal(data.rows[0]["Confidence (%)"], 72);
  assert.equal(data.trades[0].confidence, 72);
});
