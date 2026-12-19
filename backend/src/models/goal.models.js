import mongoose from "mongoose";
import { GOAL_PERIODS, GOAL_REPEATS, GOAL_STATUSES } from "../utils/goalsConfig.js";

// A goal is a DEFINITION (what to reach and over which period). Progress of the trading-metric goals is never stored:
// the client computes it from trades, guardrails and plans, so it cannot drift from the data it describes.
// The one exception is the trader's own goal (type "custom"): it is ticked off by hand, so the ticks (one YYYY-MM-DD
// string per tick, newest last) are stored with it.
const goalSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // optional: the journal this goal measures. Required for goal types that measure money, R or guardrails.
    journal: { type: mongoose.Schema.Types.ObjectId, ref: "Journal", default: null, index: true },
    // The API maps unknown/future types to custom goals; the model does not reject goal names written by newer clients.
    type: { type: String, trim: true, maxlength: 80, required: true },
    target: { type: Number, required: true },
    period: { type: String, enum: GOAL_PERIODS, default: "month" },
    // optional label shown instead of the generated one
    title: { type: String, trim: true, maxlength: 80, default: "" },
    // own goals only
    dueDate: { type: String, default: null },
    repeat: { type: String, enum: GOAL_REPEATS, default: "none" },
    completions: { type: [String], default: [] },
    status: { type: String, enum: GOAL_STATUSES, default: "active" },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

goalSchema.index({ owner: 1, status: 1, createdAt: 1 });

export const Goal = mongoose.model("Goal", goalSchema);
