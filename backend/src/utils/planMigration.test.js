import test from "node:test";
import assert from "node:assert/strict";
import { resolveJournalForLegacyPlan } from "./planMigration.js";

const ownerId = "owner-1";
const firstJournal = { _id: "journal-1", owner: ownerId, createdAt: "2025-01-01" };
const secondJournal = { _id: "journal-2", owner: ownerId, createdAt: "2025-02-01" };

test("legacy plans follow their planner's connected journal", () => {
  assert.equal(
    resolveJournalForLegacyPlan({
      planner: { linkedJournal: secondJournal._id },
      journals: [firstJournal, secondJournal],
      ownerId,
    }),
    secondJournal
  );
});

test("unconnected or invalid links fall back to the owner's oldest journal", () => {
  for (const planner of [{ linkedJournal: null }, { linkedJournal: "another-owner-journal" }]) {
    assert.equal(
      resolveJournalForLegacyPlan({ planner, journals: [secondJournal, firstJournal], ownerId }),
      firstJournal
    );
  }
});

test("journals belonging to another owner are never selected", () => {
  assert.equal(
    resolveJournalForLegacyPlan({
      planner: { linkedJournal: "foreign-journal" },
      journals: [{ _id: "foreign-journal", owner: "owner-2", createdAt: "2024-01-01" }],
      ownerId,
    }),
    null
  );
});

test("owners without a journal return no target so the migration can create a default journal", () => {
  assert.equal(resolveJournalForLegacyPlan({ planner: null, journals: [], ownerId }), null);
});
