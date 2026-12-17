# Backend operations

## Moving plans into journals

Plan entries are being moved from planner ownership to direct journal ownership. The migration preserves plan IDs and
content, assigns a plan to its planner's connected journal when that journal belongs to the same user, and otherwise
uses the user's oldest journal. If the owner has no journal, apply mode creates a `My Journal` to keep the plans
accessible. Legacy planner references remain during rollout for recovery and image cleanup.

Use the backend release containing `scripts/migrate-planner-plans-to-journals.js`:

1. Back up the production database and schedule a write pause for plan creation/updates.
2. Run `npm run migrate-planner-plans` against the intended database. This is a read-only dry run; review the reported
   pending, fallback, and default-journal counts.
3. During the write pause, run `npm run migrate-planner-plans:apply`. Confirm it exits successfully and reports
   `pending: 0`.
4. Deploy/enable the journal calendar UI only after the migration completes. Keep the updated backend and migration
   compatibility fields in place during rollout; an older planner-only client cannot display journal-owned plans.

Do not run the `:apply` command against production without an approved backup and reviewed dry-run output. The script
does not delete plan entries or planner records.
