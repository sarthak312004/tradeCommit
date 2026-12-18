import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTradePayload } from "../controllers/trade.controller.js";

test("incomplete autosaved trade payloads are accepted only as drafts", () => {
  const parsed = parseTradePayload({
    assetName: "NIFTY",
    quantity: "",
    entry: "",
    isDraft: true,
    clientMutationId: "draft-test-1",
  });

  assert.equal(parsed.assetName, "NIFTY");
  assert.equal(parsed.quantity, 0);
  assert.equal(parsed.entryPrice, 0);
  assert.equal(parsed.isDraft, true);
  assert.equal(parsed.clientMutationId, "draft-test-1");
  assert.throws(
    () => parseTradePayload({ assetName: "NIFTY", quantity: "", entry: "" }),
    /Quantity must be greater than zero/
  );
});

test("trade confidence is an optional whole-number percentage", () => {
  const parsed = parseTradePayload({
    assetName: "NIFTY",
    quantity: 1,
    entry: 100,
    confidence: "72",
  });

  assert.equal(parsed.confidence, 72);
  assert.equal(Object.hasOwn(parseTradePayload({ assetName: "NIFTY", quantity: 1, entry: 100 }), "confidence"), false);
  for (const confidence of [-1, 101, 72.5, "not-a-number", true]) {
    assert.throws(
      () => parseTradePayload({ assetName: "NIFTY", quantity: 1, entry: 100, confidence }),
      /Confidence must be a whole number between 0 and 100/
    );
  }
});
