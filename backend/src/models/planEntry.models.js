import mongoose from "mongoose";

// One plan written for one calendar day (scope "day") or one week (scope "week") of a journal.
const planEntrySchema = new mongoose.Schema(
  {
    // "YYYY-MM-DD" string (not a Date) so the plan stays on the day the user picked in every timezone
    date: {
      type: String,
      required: [true, "Plan date is required"],
      match: [/^\d{4}-\d{2}-\d{2}$/, "Plan date must be YYYY-MM-DD"],
    },
    // Missing on entries saved before weekly plans existed: read those as "day". A weekly plan's `date` is the week's first day.
    scope: {
      type: String,
      enum: { values: ["day", "week"], message: 'Plan scope must be "day" or "week"' },
      default: "day",
    },
    title: {
      type: String,
      required: [true, "Plan title is required"],
      trim: true,
      maxlength: [120, "Plan title can be at most 120 characters"],
    },
    clientMutationId: {
      type: String,
      maxlength: [128, "Client mutation ID is too long"],
    },
    content: {
      type: String, // HTML from the rich text editor
      default: "",
    },
    images: {
      type: [String],
      default: [],
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // New entries belong directly to a journal. Optional temporarily for legacy entries until the migration runs.
    journal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Journal",
      index: true,
    },
    // Retained during rollout so old planner routes and Cloudinary image folders remain recoverable.
    planner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Planner",
    },
  },
  { timestamps: true }
);

planEntrySchema.index(
  { journal: 1, date: 1, scope: 1, createdAt: 1 },
  { name: "journal_plan_calendar_lookup" }
);
planEntrySchema.index(
  { journal: 1, owner: 1, clientMutationId: 1 },
  { name: "plan_client_mutation_unique", unique: true, partialFilterExpression: { clientMutationId: { $type: "string" } } }
);

export const PlanEntry = mongoose.model("PlanEntry", planEntrySchema);
