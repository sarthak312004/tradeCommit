import assert from "node:assert/strict";
import test from "node:test";
import { parseStartingBalance } from "./startingBalance.js";

test("null and empty text clear the balance", () => {
  assert.equal(parseStartingBalance(null), null);
  assert.equal(parseStartingBalance(""), null);
});

test("accepts numbers and numeric text, rounded to cents", () => {
  assert.equal(parseStartingBalance(10000), 10000);
  assert.equal(parseStartingBalance(" 2500.456 "), 2500.46);
});

test("rejects zero, negatives, junk and absurd values", () => {
  for (const bad of [0, -5, "abc", "0", NaN, Infinity, {}, [], true, 1e13]) {
    assert.throws(() => parseStartingBalance(bad), (error) => error.statusCode === 400, String(bad));
  }
});
