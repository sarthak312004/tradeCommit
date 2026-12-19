import assert from "node:assert/strict";
import test from "node:test";
import { GOAL_TYPES, countsTowardLimit, nextCompletions, parseGoalChanges, parseNewGoal, repeatRange, serializeGoal } from "./goalsConfig.js";

const JOURNAL = "64b7f0a2c3d4e5f60718293a";
const bad = (fn) => assert.throws(fn, (error) => error.statusCode === 400);

test("accepts a valid count goal and defaults the period to month", () => {
  assert.deepEqual(parseNewGoal({ type: "trades_logged", target: "40" }), {
    type: "trades_logged", target: 40, period: "month", title: "", journalId: null,
  });
});

test("goals that measure money, R or guardrails need a journal", () => {
  for (const type of ["clean_days", "max_trades_per_day", "win_rate", "expectancy_r", "net_r", "net_pnl"]) {
    bad(() => parseNewGoal({ type, target: 2 }));
  }
  assert.equal(parseNewGoal({ type: "win_rate", target: 55.555, journalId: JOURNAL }).target, 55.56);
});

test("unknown types become named custom goals; rejects bad targets, periods, ids and long titles", () => {
  bad(() => parseNewGoal(null));
  bad(() => parseNewGoal([]));
  assert.deepEqual(parseNewGoal({ type: "moon_shot", title: "Land the moon shot", target: 3, repeat: "weekly" }), {
    type: "custom", target: 3, period: "month", title: "Land the moon shot", journalId: null, dueDate: null, repeat: "weekly",
  });
  assert.deepEqual(parseNewGoal({ type: "Read every morning", target: 1 }), {
    type: "custom", target: 1, period: "month", title: "Read every morning", journalId: null, dueDate: null, repeat: "none",
  });
  bad(() => parseNewGoal({ type: "trades_logged", target: 0 }));
  bad(() => parseNewGoal({ type: "trades_logged", target: 2.5 }));
  bad(() => parseNewGoal({ type: "trades_logged", target: 5000 }));
  bad(() => parseNewGoal({ type: "trades_logged", target: "abc" }));
  bad(() => parseNewGoal({ type: "trades_logged", target: Infinity }));
  bad(() => parseNewGoal({ type: "journal_days", target: 32 }));
  bad(() => parseNewGoal({ type: "trades_logged", target: 5, period: "year" }));
  bad(() => parseNewGoal({ type: "trades_logged", target: 5, journalId: "not-an-id" }));
  bad(() => parseNewGoal({ type: "trades_logged", target: 5, title: "x".repeat(81) }));
  bad(() => parseNewGoal({ type: "net_r", target: 0, journalId: JOURNAL }));
  bad(() => parseNewGoal({ type: "win_rate", target: 101, journalId: JOURNAL }));
});

test("ignores owner and status smuggled into the body", () => {
  const parsed = parseNewGoal({ type: "journal_days", target: 10, owner: "someone", status: "archived", _id: "x" });
  assert.deepEqual(Object.keys(parsed).sort(), ["journalId", "period", "target", "title", "type"]);
});

test("changes are validated against the stored goal and cannot touch type or journal", () => {
  const current = { type: "journal_days", period: "month" };
  assert.deepEqual(parseGoalChanges({ target: 12, title: " Show up " }, current), { target: 12, title: "Show up" });
  const archived = parseGoalChanges({ status: "archived", type: "net_pnl", journalId: JOURNAL }, current);
  assert.equal(archived.status, "archived");
  assert.ok(archived.archivedAt instanceof Date);
  assert.equal("type" in archived, false);
  assert.equal(parseGoalChanges({ status: "active" }, current).archivedAt, null);
  bad(() => parseGoalChanges({}, current));
  bad(() => parseGoalChanges({ target: 99 }, current));
  bad(() => parseGoalChanges({ status: "deleted" }, current));
  bad(() => parseGoalChanges("x", current));
});

test("every goal type has a sane rule", () => {
  for (const [type, rule] of Object.entries(GOAL_TYPES)) {
    assert.ok(["count", "limit", "value", "check"].includes(rule.kind), type);
    assert.ok(rule.min < rule.max, type);
    assert.ok(["optional", "required", "none"].includes(rule.journal), type);
  }
});

test("serializeGoal exposes only the client fields", () => {
  const out = serializeGoal({ _id: "abc", owner: "secret", journal: JOURNAL, type: "net_r", target: 3, period: "week", status: "active" });
  assert.deepEqual(Object.keys(out).sort(), ["completions", "createdAt", "dueDate", "id", "journalId", "period", "repeat", "status", "target", "title", "type", "updatedAt"]);
  assert.equal(out.journalId, JOURNAL);
  assert.deepEqual([out.dueDate, out.repeat, out.completions], [null, "none", []]);
});

const NOW = new Date("2026-12-19T12:00:00Z"); // Saturday

test("an own goal needs a name and takes an optional due date, repeat and ticks per repeat", () => {
  assert.deepEqual(parseNewGoal({ type: "custom", title: " Review my week " }), {
    type: "custom", target: 1, period: "month", title: "Review my week", journalId: null, dueDate: null, repeat: "none",
  });
  assert.deepEqual(parseNewGoal({ type: "custom", title: "Gym", target: "3", repeat: "weekly", dueDate: "2027-01-31", journalId: JOURNAL }), {
    type: "custom", target: 3, period: "month", title: "Gym", journalId: null, dueDate: "2027-01-31", repeat: "weekly",
  });
  bad(() => parseNewGoal({ type: "custom" }));
  bad(() => parseNewGoal({ type: "custom", title: "   " }));
  bad(() => parseNewGoal({ type: "custom", title: "x", repeat: "hourly" }));
  bad(() => parseNewGoal({ type: "custom", title: "x", dueDate: "2026-02-30" }));
  bad(() => parseNewGoal({ type: "custom", title: "x", dueDate: "tomorrow" }));
  bad(() => parseNewGoal({ type: "custom", title: "x", target: 0 }));
  bad(() => parseNewGoal({ type: "custom", title: "x", target: 101 }));
});

test("own-goal changes: rename, due date, repeat and ticks; metric goals refuse them", () => {
  const own = { type: "custom", repeat: "none" };
  assert.deepEqual(parseGoalChanges({ title: "New", dueDate: "", repeat: "daily" }, own, NOW), { title: "New", dueDate: null, repeat: "daily" });
  bad(() => parseGoalChanges({ title: " " }, own, NOW));
  const tick = parseGoalChanges({ complete: true, on: "2026-12-19" }, own, NOW);
  assert.deepEqual(tick, { completion: { done: true, on: "2026-12-19" } });
  bad(() => parseGoalChanges({ complete: "yes", on: "2026-12-19" }, own, NOW));
  bad(() => parseGoalChanges({ complete: true }, own, NOW));
  bad(() => parseGoalChanges({ complete: true, on: "2026-12-01" }, own, NOW)); // no backfilling
  bad(() => parseGoalChanges({ complete: true, on: "2026-12-30" }, own, NOW));
  const metric = { type: "journal_days", period: "month" };
  for (const body of [{ complete: true, on: "2026-12-19" }, { dueDate: "2027-01-01" }, { repeat: "daily" }]) bad(() => parseGoalChanges(body, metric, NOW));
});

test("repeat ranges: the day, the Monday-to-Sunday week and the calendar month", () => {
  assert.deepEqual(repeatRange("daily", "2026-12-19"), { from: "2026-12-19", to: "2026-12-19" });
  assert.deepEqual(repeatRange("weekly", "2026-12-19"), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(repeatRange("weekly", "2026-12-20"), { from: "2026-12-14", to: "2026-12-20" });
  assert.deepEqual(repeatRange("monthly", "2028-02-10"), { from: "2028-02-01", to: "2028-02-29" });
  assert.equal(repeatRange("none", "2026-12-19"), null);
});

test("ticks add once per target, undo removes the newest tick of the period, and double clicks are refused", () => {
  const conflict = (fn) => assert.throws(fn, (error) => error.statusCode === 409);
  const once = { type: "custom", repeat: "none", target: 1, completions: [] };
  assert.deepEqual(nextCompletions(once, { done: true, on: "2026-12-19" }), ["2026-12-19"]);
  conflict(() => nextCompletions({ ...once, completions: ["2026-12-19"] }, { done: true, on: "2026-12-19" }));
  assert.deepEqual(nextCompletions({ ...once, completions: ["2026-12-19"] }, { done: false, on: "2026-12-19" }), []);
  conflict(() => nextCompletions(once, { done: false, on: "2026-12-19" }));

  const weekly = { type: "custom", repeat: "weekly", target: 2, completions: ["2026-12-08", "2026-12-14"] };
  assert.deepEqual(nextCompletions(weekly, { done: true, on: "2026-12-18" }), ["2026-12-08", "2026-12-14", "2026-12-18"]);
  conflict(() => nextCompletions({ ...weekly, completions: ["2026-12-14", "2026-12-15"] }, { done: true, on: "2026-12-19" }));
  // undo only touches the current week
  assert.deepEqual(nextCompletions(weekly, { done: false, on: "2026-12-19" }), ["2026-12-08"]);
  assert.deepEqual(nextCompletions({ ...weekly, completions: ["2026-12-08"] }, { done: false, on: "2026-12-09" }), []);
  conflict(() => nextCompletions({ ...weekly, completions: ["2026-12-08"] }, { done: false, on: "2026-12-19" }));
  // a repeating goal that has ended takes no more ticks
  conflict(() => nextCompletions({ ...weekly, completions: [], dueDate: "2026-12-10" }, { done: true, on: "2026-12-19" }));
  // a one-off can still be finished late
  assert.deepEqual(nextCompletions({ ...once, dueDate: "2026-12-10" }, { done: true, on: "2026-12-19" }), ["2026-12-19"]);
});

test("a finished one-off goal of your own no longer uses up the plan", () => {
  const base = { type: "custom", status: "active", repeat: "none", target: 1, completions: [] };
  assert.equal(countsTowardLimit(base), true);
  assert.equal(countsTowardLimit({ ...base, completions: ["2026-12-19"] }), false);
  assert.equal(countsTowardLimit({ ...base, repeat: "daily", completions: ["2026-12-19"] }), true);
  assert.equal(countsTowardLimit({ ...base, status: "archived" }), false);
  assert.equal(countsTowardLimit({ type: "net_r", status: "active", target: 3 }), true);
});
