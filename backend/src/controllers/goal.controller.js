import mongoose from "mongoose";
import { Goal } from "../models/goal.models.js";
import { Journal } from "../models/journal.models.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getEntitlements } from "../utils/entitlements.js";
import { countsTowardLimit, nextCompletions, parseGoalChanges, parseNewGoal, serializeGoal } from "../utils/goalsConfig.js";
import { createWithinPlanLimit, planLimitError } from "../utils/planLimits.js";

// Goals are definitions only; every query below is scoped to req.user._id (an id in the URL or body is never enough).

const requireGoalId = (goalId) => {
  if (!mongoose.isValidObjectId(goalId)) throw new ApiError(404, "Goal not found");
  return goalId;
};

// a one-off goal of the trader's own that is already ticked off no longer uses up the plan's allowance
const finishedOneOff = { type: "custom", repeat: "none", $expr: { $gte: [{ $size: { $ifNull: ["$completions", []] } }, "$target"] } };
const countActive = (userId) => Goal.countDocuments({ owner: userId, status: "active", $nor: [finishedOneOff] });

/** GET /api/v1/goals: the user's goals, oldest first (archived ones included so the client can offer "restore"). */
export const getGoals = asyncHandler(async (req, res) => {
  const goals = await Goal.find({ owner: req.user._id }).sort({ createdAt: 1 }).limit(200);
  return res.status(200).json(new ApiResponse(200, goals.map(serializeGoal), "Goals fetched successfully"));
});

/** POST /api/v1/goals: blocked with 403 PLAN_LIMIT (feature maxActiveGoals) when the plan's active goals are used up. */
export const createGoal = asyncHandler(async (req, res) => {
  const parsed = parseNewGoal(req.body);

  if (parsed.journalId) {
    const journal = await Journal.exists({ _id: parsed.journalId, owner: req.user._id });
    if (!journal) throw new ApiError(404, "Journal not found");
  }

  const goal = await createWithinPlanLimit({
    user: req.user,
    limitKey: "maxActiveGoals",
    noun: "active goal",
    countOwned: () => countActive(req.user._id),
    create: () =>
      Goal.create({
        owner: req.user._id,
        journal: parsed.journalId,
        type: parsed.type,
        target: parsed.target,
        period: parsed.period,
        title: parsed.title,
        ...(parsed.type === "custom" ? { dueDate: parsed.dueDate, repeat: parsed.repeat } : {}),
      }),
    remove: (created) => Goal.deleteOne({ _id: created._id, owner: req.user._id }),
  });

  return res.status(201).json(new ApiResponse(201, serializeGoal(goal), "Goal created successfully"));
});

/** PATCH /api/v1/goals/:goalId: target, period, title, status (archive / restore) and, for own goals, dueDate, repeat and ticks. */
export const updateGoal = asyncHandler(async (req, res) => {
  const goalId = requireGoalId(req.params.goalId);
  const current = await Goal.findOne({ _id: goalId, owner: req.user._id });
  if (!current) throw new ApiError(404, "Goal not found");

  const { completion, ...changes } = parseGoalChanges(req.body, current);
  const completions = completion ? nextCompletions(current, completion) : null;
  if (completions) changes.completions = completions;

  // an archived goal being restored, or a finished one-off being un-ticked, uses the plan's allowance again
  const next = {
    type: current.type,
    status: changes.status ?? current.status,
    repeat: changes.repeat ?? current.repeat,
    target: changes.target ?? current.target,
    completions: completions ?? current.completions,
  };
  if (!countsTowardLimit(current) && countsTowardLimit(next)) {
    const limit = getEntitlements(req.user).maxActiveGoals;
    if (limit !== null && (await countActive(req.user._id)) >= limit) throw planLimitError("maxActiveGoals", limit, "active goal");
  }

  // a tick replaces the whole list, so it only applies if nobody ticked in between (two tabs, a double click)
  const filter = { _id: goalId, owner: req.user._id, ...(completions ? { completions: [...(current.completions ?? [])] } : {}) };
  const goal = await Goal.findOneAndUpdate(filter, { $set: changes }, { new: true, runValidators: true });
  if (!goal) {
    if (completions && (await Goal.exists({ _id: goalId, owner: req.user._id }))) throw new ApiError(409, "This goal just changed. Try again.");
    throw new ApiError(404, "Goal not found");
  }

  return res.status(200).json(new ApiResponse(200, serializeGoal(goal), "Goal updated successfully"));
});

/** DELETE /api/v1/goals/:goalId */
export const deleteGoal = asyncHandler(async (req, res) => {
  const goalId = requireGoalId(req.params.goalId);
  const result = await Goal.deleteOne({ _id: goalId, owner: req.user._id });
  if (result.deletedCount === 0) throw new ApiError(404, "Goal not found");
  return res.status(200).json(new ApiResponse(200, { goalId }, "Goal deleted successfully"));
});
