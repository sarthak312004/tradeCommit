const idOf = (value) => String(value?._id ?? value?.id ?? value ?? "");

/** Connected planners win; otherwise use the owner's oldest journal for a stable, repeatable migration. */
export const resolveJournalForLegacyPlan = ({ planner, journals, ownerId }) => {
  const ownedJournals = (journals ?? [])
    .filter((journal) => idOf(journal.owner) === idOf(ownerId))
    .sort((left, right) => (
      new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime()
      || idOf(left).localeCompare(idOf(right))
    ));

  if (planner?.linkedJournal) {
    const linked = ownedJournals.find((journal) => idOf(journal) === idOf(planner.linkedJournal));
    if (linked) return linked;
  }
  return ownedJournals[0] ?? null;
};
