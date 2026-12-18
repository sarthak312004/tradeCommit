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
