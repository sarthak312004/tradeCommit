import { ApiError } from "./ApiError.js";

// Goal definitions: which kinds exist, what their target may be, and whether they need a journal.
// Keep GOAL_TYPES in step with frontend/src/utils/goals.js (the client computes progress from the same keys).
//
//   kind "count"   a whole number the trader works towards inside the period
//   kind "limit"   a ceiling the trader stays under (progress is "clean" until broken)
//   kind "value"   a decimal target (percent, R, or an amount in the journal's currency)
//   kind "check"   the trader's own goal ("Review my week"): ticked off by hand, `target` is how many ticks per repeat
export const GOAL_PERIODS = ["week", "month"];
export const GOAL_REPEATS = ["none", "daily", "weekly", "monthly"];
export const MAX_COMPLETIONS = 500;
export const GOAL_STATUSES = ["active", "archived"];
export const MAX_GOAL_TITLE_LENGTH = 80;
const MAX_AMOUNT = 1_000_000_000_000;

export const GOAL_TYPES = {
  trades_logged: { kind: "count", min: 1, max: 1000, journal: "optional" },
  journal_days: { kind: "count", min: 1, max: 31, journal: "optional" },
  plans_written: { kind: "count", min: 1, max: 100, journal: "optional" },
  clean_days: { kind: "count", min: 1, max: 31, journal: "required" },
  max_trades_per_day: { kind: "limit", min: 1, max: 1000, journal: "required" },
  win_rate: { kind: "value", min: 1, max: 100, journal: "required" },
  expectancy_r: { kind: "value", min: -10, max: 10, journal: "required", nonZero: true },
  net_r: { kind: "value", min: -10000, max: 10000, journal: "required", nonZero: true },
  net_pnl: { kind: "value", min: -MAX_AMOUNT, max: MAX_AMOUNT, journal: "required", nonZero: true },
  custom: { kind: "check", min: 1, max: 100, journal: "none" },
};

export const GOAL_TYPE_KEYS = Object.keys(GOAL_TYPES);

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isBlank = (value) => value === undefined || value === null || value === "";

const toNumber = (value) => {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value.trim());
  return NaN;
};

const parseTarget = (type, raw) => {
  const rule = GOAL_TYPES[type];
  const parsed = toNumber(raw);
  if (!Number.isFinite(parsed)) throw new ApiError(400, "Target must be a number");
  if (rule.kind !== "value" && !Number.isInteger(parsed)) throw new ApiError(400, "Target must be a whole number");
  if (parsed < rule.min || parsed > rule.max) throw new ApiError(400, `Target must be between ${rule.min} and ${rule.max}`);
  if (rule.nonZero && parsed === 0) throw new ApiError(400, "Target cannot be zero");
  return rule.kind === "value" ? Math.round(parsed * 100) / 100 : parsed;
};

const parseTitle = (raw) => {
  if (isBlank(raw)) return "";
  if (typeof raw !== "string") throw new ApiError(400, "Title must be text");
  const title = raw.trim();
  if (title.length > MAX_GOAL_TITLE_LENGTH) throw new ApiError(400, `Title can be up to ${MAX_GOAL_TITLE_LENGTH} characters`);
  return title;
};

const parsePeriod = (raw, fallback) => {
  if (raw === undefined) return fallback;
  if (!GOAL_PERIODS.includes(raw)) throw new ApiError(400, "Period must be week or month");
  return raw;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const isDateKey = (value) =>
  typeof value === "string" && DATE_KEY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

const shiftKey = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The day / Monday-to-Sunday week / calendar month that contains `key`, or null for a goal that does not repeat. */
export const repeatRange = (repeat, key) => {
  if (repeat === "daily") return { from: key, to: key };
  if (repeat === "weekly") {
    const offset = (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
    const from = shiftKey(key, -offset);
    return { from, to: shiftKey(from, 6) };
  }
  if (repeat === "monthly") {
    const [year, month] = key.split("-").map(Number);
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const prefix = key.slice(0, 7);
    return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, "0")}` };
  }
  return null;
};

export const countInRange = (completions, range) => (range ? completions.filter((key) => key >= range.from && key <= range.to).length : completions.length);

const parseDueDate = (raw) => {
  if (isBlank(raw)) return null;
  if (!isDateKey(raw) || raw < "2000-01-01" || raw > "2100-12-31") throw new ApiError(400, "Due date is not valid");
  return raw;
};

const parseRepeat = (raw, fallback) => {
  if (raw === undefined) return fallback;
  if (!GOAL_REPEATS.includes(raw)) throw new ApiError(400, "Repeat must be never, daily, weekly or monthly");
  return raw;
};

// The day a tick belongs to is the client's calendar day, so allow a little slack for time zones, but never
// backfill history: rewards have to be earned on the day.
const parseTickDate = (raw, now) => {
  if (!isDateKey(raw)) throw new ApiError(400, "Date is not valid");
  const today = now.toISOString().slice(0, 10);
  if (raw < shiftKey(today, -2) || raw > shiftKey(today, 2)) throw new ApiError(400, "You can only tick a goal off for today");
  return raw;
};

const parseJournalId = (raw) => {
  if (isBlank(raw)) return null;
  if (typeof raw !== "string" || !/^[0-9a-fA-F]{24}$/.test(raw)) throw new ApiError(400, "Journal is not valid");
  return raw;
};

/**
 * Validates the body of POST /goals. Returns a clean definition; ownership of `journalId` is checked by the controller.
 * Never trusts `owner`, `status` or any other field: only these five are read.
 */
export const parseNewGoal = (raw) => {
  if (!isPlainObject(raw)) throw new ApiError(400, "Goal must be an object");
  // Unknown or future goal types are allowed as named custom goals. This keeps the API flexible and prevents older
  // clients or newly added goal ideas from becoming a server-side dead end.
  if (!GOAL_TYPE_KEYS.includes(raw.type)) {
    const title = parseTitle(raw.title) || parseTitle(typeof raw.type === "string" ? raw.type : "");
    if (!title) throw new ApiError(400, "Give your goal a name");
    return {
      type: "custom",
      target: parseTarget("custom", isBlank(raw.target) ? 1 : raw.target),
      period: "month",
      title,
      journalId: null,
      dueDate: parseDueDate(raw.dueDate),
      repeat: parseRepeat(raw.repeat, "none"),
    };
  }
  const rule = GOAL_TYPES[raw.type];

  if (raw.type === "custom") {
    const title = parseTitle(raw.title);
    if (!title) throw new ApiError(400, "Give your goal a name");
    return {
      type: "custom",
      target: parseTarget("custom", isBlank(raw.target) ? 1 : raw.target),
      period: "month",
      title,
      journalId: null,
      dueDate: parseDueDate(raw.dueDate),
      repeat: parseRepeat(raw.repeat, "none"),
    };
  }

  const journalId = parseJournalId(raw.journalId);
  if (rule.journal === "required" && !journalId) throw new ApiError(400, "Choose a journal for this goal");

  return {
    type: raw.type,
    target: parseTarget(raw.type, raw.target),
    period: parsePeriod(raw.period, "month"),
    title: parseTitle(raw.title),
    journalId,
  };
};

/**
 * Validates the body of PATCH /goals/:id against the stored goal. Only target, period, title and status may change
 * (the type and journal are part of what the goal IS: create a new goal instead). The trader's own goals can also
 * change `dueDate` and `repeat`, and be ticked off with { complete: true | false, on: "YYYY-MM-DD" }: that comes
 * back as `changes.completion`, which the controller turns into the new list of ticks (see nextCompletions).
 */
export const parseGoalChanges = (raw, current, now = new Date()) => {
  if (!isPlainObject(raw)) throw new ApiError(400, "Changes must be an object");
  const changes = {};
  const own = current.type === "custom";

  if (raw.target !== undefined) changes.target = parseTarget(current.type, raw.target);
  if (raw.period !== undefined && !own) changes.period = parsePeriod(raw.period, current.period);
  if (raw.title !== undefined) {
    changes.title = parseTitle(raw.title);
    if (own && !changes.title) throw new ApiError(400, "Give your goal a name");
  }
  for (const field of ["dueDate", "repeat", "complete"]) {
    if (raw[field] !== undefined && !own) throw new ApiError(400, "Only your own goals have a due date, repeat or ticks");
  }
  if (raw.dueDate !== undefined) changes.dueDate = parseDueDate(raw.dueDate);
  if (raw.repeat !== undefined) changes.repeat = parseRepeat(raw.repeat, current.repeat);
  if (raw.complete !== undefined) {
    if (typeof raw.complete !== "boolean") throw new ApiError(400, "Complete must be true or false");
    changes.completion = { done: raw.complete, on: parseTickDate(raw.on, now) };
  }
  if (raw.status !== undefined) {
    if (!GOAL_STATUSES.includes(raw.status)) throw new ApiError(400, "Status must be active or archived");
    changes.status = raw.status;
    changes.archivedAt = raw.status === "archived" ? new Date() : null;
  }

  if (Object.keys(changes).length === 0) throw new ApiError(400, "Nothing to update");
  return changes;
};

/**
 * The list of ticks after one tick (or one undo) on `current`. Ticks are day keys, newest last; a goal is done for
 * its period once the ticks inside it reach `target`. Throws 409 instead of letting a double click earn twice.
 */
export const nextCompletions = (current, { done, on }) => {
  const list = Array.isArray(current.completions) ? [...current.completions] : [];
  const repeat = current.repeat ?? "none";
  const range = repeatRange(repeat, on);
  if (done) {
    if (repeat !== "none" && current.dueDate && on > current.dueDate) throw new ApiError(409, "This goal has ended");
    if (countInRange(list, range) >= current.target) throw new ApiError(409, "Already done for this period");
    list.push(on);
    return list.slice(-MAX_COMPLETIONS);
  }
  for (let index = list.length - 1; index >= 0; index -= 1) {
    if (!range || (list[index] >= range.from && list[index] <= range.to)) {
      list.splice(index, 1);
      return list;
    }
  }
  throw new ApiError(409, "Nothing to undo");
};

/** Active goals use up the plan's allowance, except a one-off goal of the trader's own that is already ticked off. */
export const countsTowardLimit = (goal) => {
  if ((goal.status ?? "active") !== "active") return false;
  const finishedOneOff = goal.type === "custom" && (goal.repeat ?? "none") === "none" && (goal.completions?.length ?? 0) >= goal.target;
  return !finishedOneOff;
};

export const serializeGoal = (goal) => {
  const knownType = GOAL_TYPE_KEYS.includes(goal.type);
  return {
    id: String(goal._id),
    type: knownType ? goal.type : "custom",
    target: goal.target,
    period: goal.period ?? "month",
    title: goal.title || (!knownType ? String(goal.type ?? "Custom goal") : ""),
    status: goal.status ?? "active",
    journalId: knownType ? (goal.journal ? String(goal.journal) : null) : null,
    dueDate: goal.dueDate ?? null,
    repeat: goal.repeat ?? "none",
    completions: Array.isArray(goal.completions) ? [...goal.completions] : [],
    createdAt: goal.createdAt ? new Date(goal.createdAt).toISOString() : null,
    updatedAt: goal.updatedAt ? new Date(goal.updatedAt).toISOString() : null,
  };
};
