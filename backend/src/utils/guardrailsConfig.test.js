import assert from "node:assert/strict";
import test from "node:test";
import { parseGuardrails, serializeGuardrails } from "./guardrailsConfig.js";

test("null clears the guardrails", () => assert.equal(parseGuardrails(null), null));

test("accepts a full valid set and normalises numeric strings", () => {
  assert.deepEqual(parseGuardrails({ stopLossRequired: true, maxDailyLoss: "500.456", maxTradesPerDay: "5", maxRiskPerTrade: 100 }), {
    stopLossRequired: true, maxDailyLoss: 500.46, maxTradesPerDay: 5, maxRiskPerTrade: 100,
  });
});

test("blank optional rules become null, and one active rule is enough", () => {
  assert.deepEqual(parseGuardrails({ maxTradesPerDay: 3, maxDailyLoss: "" }), {
    stopLossRequired: false, maxDailyLoss: null, maxTradesPerDay: 3, maxRiskPerTrade: null,
  });
});

test("rejects empty, non-object and invalid values", () => {
  for (const bad of [{}, [], "x", 5, { stopLossRequired: "yes" }, { maxDailyLoss: -1 }, { maxDailyLoss: 0 }, { maxTradesPerDay: 2.5 }, { maxTradesPerDay: 0 }, { maxTradesPerDay: 5000 }, { maxRiskPerTrade: "abc" }, { maxRiskPerTrade: Infinity }]) {
    assert.throws(() => parseGuardrails(bad), (error) => error.statusCode === 400, JSON.stringify(bad));
  }
});

test("serialize handles missing guardrails", () => {
  assert.equal(serializeGuardrails(undefined), null);
  assert.equal(serializeGuardrails({ stopLossRequired: true }).maxDailyLoss, null);
});
