import assert from "node:assert/strict";
import test from "node:test";
import { applyContextToFields, parseCustomFields } from "./customFields.js";

test("parses multi-select options and selected tags", () => {
  assert.deepEqual(parseCustomFields([{
    key: "setup",
    label: "Setup",
    type: "multiSelect",
    options: ["Breakout", " Pullback ", "Breakout"],
    value: ["Pullback", "Breakout", "Pullback"],
  }]), [{
    key: "setup",
    label: "Setup",
    type: "multiSelect",
    options: ["Breakout", "Pullback"],
    value: ["Pullback", "Breakout"],
  }]);
});

test("applies changed multi-select options without losing a trade's selected tags", () => {
  const result = applyContextToFields([{
    key: "setup",
    label: "Setup",
    type: "multiSelect",
    options: ["Breakout"],
    value: ["Breakout"],
  }], [{
    key: "setup",
    label: "Setup",
    type: "multiSelect",
    options: ["Breakout", "Pullback"],
    value: [],
  }]);

  assert.deepEqual(result, {
    fields: [{
      key: "setup",
      label: "Setup",
      type: "multiSelect",
      options: ["Breakout", "Pullback"],
      value: ["Breakout"],
    }],
    changed: true,
  });
});

test("removing a shared tag removes it from existing trade selections", () => {
  const result = applyContextToFields([{
    key: "confirmation",
    label: "Confirmation",
    type: "multiSelect",
    options: ["Volume", "Breakout"],
    value: ["Volume", "Breakout"],
  }], [{
    key: "confirmation",
    label: "Confirmation",
    type: "multiSelect",
    options: ["Volume"],
    value: [],
  }]);

  assert.deepEqual(result, {
    fields: [{
      key: "confirmation",
      label: "Confirmation",
      type: "multiSelect",
      options: ["Volume"],
      value: ["Volume"],
    }],
    changed: true,
  });
});

test("syncs shared tag options to a same-name property that has a different key", () => {
  const result = applyContextToFields([{
    key: "trade-confirmation",
    label: "Confirmation",
    type: "multiSelect",
    options: ["Volume"],
    value: ["Volume"],
  }], [{
    key: "context-confirmation",
    label: "Confirmation",
    type: "multiSelect",
    options: ["Volume", "Breakout"],
    value: [],
  }]);

  assert.deepEqual(result, {
    fields: [{
      key: "trade-confirmation",
      label: "Confirmation",
      type: "multiSelect",
      options: ["Volume", "Breakout"],
      value: ["Volume"],
    }],
    changed: true,
  });
});
