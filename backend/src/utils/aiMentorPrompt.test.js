import assert from "node:assert/strict";
import test from "node:test";
import { buildMentorPrompt, JOURNAL_CONTEXT_NOTE, sanitizeReview } from "./aiMentorPrompt.js";
import { buildRangePrompt } from "./aiRangePrompt.js";

const journal = { journalName: "Journal", currency: "USD", mode: "live", context: null };

test("weekly and range prompts tell the mentor not to invent missing strategy rules", () => {
  const { prompt: weeklyPrompt } = buildMentorPrompt({
    journal,
    weekStart: "2026-09-28",
    weekEnd: "2026-10-04",
    weekTrades: [],
    priorTrades: [],
    allTradesToDate: [],
  });
  const { prompt: rangePrompt } = buildRangePrompt({
    journal,
    rangeStart: "2026-09-28",
    rangeEnd: "2026-10-04",
    rangeTrades: [],
    priorTrades: [],
    allTradesToDate: [],
  });

  for (const prompt of [weeklyPrompt, rangePrompt]) {
    assert.match(prompt, /no usable written strategy; assess only observable trade-log patterns and do not invent rules/);
  }
});

test("sanitized feedback keeps the optional-context note for the report", () => {
  const review = sanitizeReview(
    { headline: "A measured review", summary: "Patterns are limited in this sample." },
    {},
    { contextNote: JOURNAL_CONTEXT_NOTE }
  );

  assert.equal(review.contextNote, JOURNAL_CONTEXT_NOTE);
});
