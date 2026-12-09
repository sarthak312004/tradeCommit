import test from "node:test";
import assert from "node:assert/strict";
import { ownedDeletionFilters } from "./accountDeletion.js";

const containsWildcard = (value) =>
  JSON.stringify(value).includes('{}') || JSON.stringify(value).includes('"$in":[]');

test("account deletion filters are scoped to one owner and email", () => {
  const userId = "507f1f77bcf86cd799439011";
  const email = "one@example.com";
  const filters = ownedDeletionFilters(userId, email);

  for (const filter of Object.values(filters.owner)) assert.deepEqual(filter, { owner: userId });
  for (const filter of Object.values(filters.user)) assert.deepEqual(filter, { user: userId });
  assert.deepEqual(filters.userId.billingEvents, { userId });
  assert.deepEqual(filters.email.emailVerifications, { email });
  assert.deepEqual(filters.userDocument, { _id: userId });

  assert.equal(containsWildcard(filters), false);
});

test("changing the target id does not affect another owner", () => {
  const first = ownedDeletionFilters("user-a", "a@example.com");
  const second = ownedDeletionFilters("user-b", "b@example.com");

  assert.notDeepEqual(first.owner.trades, second.owner.trades);
  assert.notDeepEqual(first.user.feedback, second.user.feedback);
  assert.equal(first.owner.trades.owner, "user-a");
  assert.equal(second.owner.trades.owner, "user-b");
});
