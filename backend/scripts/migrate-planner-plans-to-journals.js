import "dotenv/config";
import mongoose from "mongoose";
import { Journal } from "../src/models/journal.models.js";
import { PlanEntry } from "../src/models/planEntry.models.js";
import { Planner } from "../src/models/planner.models.js";
import { dbConnection } from "../src/db/dbConnection.js";
import { resolveJournalForLegacyPlan } from "../src/utils/planMigration.js";

const apply = process.argv.includes("--apply");
const DEFAULT_JOURNAL_NAME = "My Journal";

const main = async () => {
  try {
    await dbConnection();
    const entries = await PlanEntry.find({
      $or: [{ journal: { $exists: false } }, { journal: null }],
    }).select("_id owner planner").lean();

    const ownerIds = [...new Map(entries.map((entry) => [String(entry.owner), entry.owner])).values()];
    const plannerIds = [...new Map(entries.filter((entry) => entry.planner).map((entry) => [String(entry.planner), entry.planner])).values()];
    const [planners, journals] = await Promise.all([
      Planner.find({ _id: { $in: plannerIds } }).select("_id owner linkedJournal").lean(),
      Journal.find({ owner: { $in: ownerIds } }).select("_id owner createdAt").sort({ createdAt: 1, _id: 1 }).lean(),
    ]);

    const plannerById = new Map(planners.map((planner) => [String(planner._id), planner]));
    const journalsByOwner = new Map();
    for (const journal of journals) {
      const ownerKey = String(journal.owner);
      journalsByOwner.set(ownerKey, [...(journalsByOwner.get(ownerKey) ?? []), journal]);
    }

    const missingJournalOwners = new Set();
    const assignments = [];
    for (const entry of entries) {
      const ownerKey = String(entry.owner);
      const ownerJournals = journalsByOwner.get(ownerKey) ?? [];
      const target = resolveJournalForLegacyPlan({
        planner: plannerById.get(String(entry.planner)),
        journals: ownerJournals,
        ownerId: entry.owner,
      });
      if (target) {
        assignments.push({ entry, journal: target });
      } else {
        missingJournalOwners.add(ownerKey);
        assignments.push({ entry, journal: null });
      }
    }

    const createdJournalIds = new Map();
    if (apply && missingJournalOwners.size > 0) {
      for (const ownerKey of missingJournalOwners) {
        const ownerId = ownerIds.find((candidate) => String(candidate) === ownerKey);
        if (!ownerId) throw new Error(`Could not resolve owner ${ownerKey}`);
        const created = await Journal.create({ journalName: DEFAULT_JOURNAL_NAME, owner: ownerId });
        createdJournalIds.set(ownerKey, created._id);
      }
    }

    let migrated = 0;
    if (apply) {
      const operations = assignments.map(({ entry, journal }) => {
        const targetId = journal?._id ?? createdJournalIds.get(String(entry.owner));
        if (!targetId) return null;
        return {
          updateOne: {
            filter: { _id: entry._id, owner: entry.owner, $or: [{ journal: { $exists: false } }, { journal: null }] },
            update: { $set: { journal: targetId } },
          },
        };
      }).filter(Boolean);

      if (operations.length > 0) {
        const result = await PlanEntry.bulkWrite(operations, { ordered: false });
        migrated = result.modifiedCount ?? result.nModified ?? 0;
      }

      const unresolved = await PlanEntry.countDocuments({
        $or: [{ journal: { $exists: false } }, { journal: null }],
      });
      if (unresolved > 0) throw new Error(`${unresolved} plan entries still have no journal; legacy index was not changed.`);

      const indexes = await PlanEntry.collection.indexes();
      if (indexes.some((index) => index.name === "weekly_plan_per_planner_date")) {
        await PlanEntry.collection.dropIndex("weekly_plan_per_planner_date");
      }
      await PlanEntry.collection.createIndex(
        { journal: 1, date: 1, scope: 1, createdAt: 1 },
        { name: "journal_plan_calendar_lookup" }
      );
    }

    console.log(JSON.stringify({
      mode: apply ? "apply" : "dry-run",
      pending: entries.length,
      linkedAssignments: assignments.filter(({ journal, entry }) =>
        journal && String(journal._id) === String(plannerById.get(String(entry.planner))?.linkedJournal)
      ).length,
      fallbackAssignments: assignments.filter(({ journal, entry }) =>
        journal && String(journal._id) !== String(plannerById.get(String(entry.planner))?.linkedJournal)
      ).length,
      ownersNeedingDefaultJournal: missingJournalOwners.size,
      createdJournals: createdJournalIds.size,
      migrated,
    }));
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error("Planner plan migration failed:", error?.message ?? error);
  process.exitCode = 1;
});
