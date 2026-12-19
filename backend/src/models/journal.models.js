import mongoose from "mongoose";
import { DEFAULT_CURRENCY, isValidCurrency } from "../constants/currency.js";
import { customFieldSchema } from "./customField.schema.js";

// limit on the visible text; the stored HTML also carries formatting tags, so it gets a larger cap
export const MAX_STRATEGY_LENGTH = 6000;
export const MAX_STRATEGY_HTML_LENGTH = 24000;

// Background about how this journal is traded. Edited from the journal header and read by
// the trade form (default properties) and, later, by AI features (strategy + attributes).
const journalContextSchema = new mongoose.Schema(
  {
    // sanitised HTML from the context editor (older journals hold plain text, which still works)
    strategy: { type: String, trim: true, maxlength: MAX_STRATEGY_HTML_LENGTH, default: "" },
    // properties added to every new trade form in this journal; `value` is the default
    attributes: { type: [customFieldSchema], default: [] },
  },
  { _id: false }
);

const journalAutoLogSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    brokerId: { type: String, trim: true, default: "zerodha" },
    webhookToken: { type: String, trim: true, select: false },
    processedOrderIds: { type: [String], default: [], select: false },
    totalLoggedCount: { type: Number, default: 0 },
    lastReceivedAt: { type: Date, default: null },
    lastStatus: { type: String, enum: ["idle", "ok", "error"], default: "idle" },
    lastMessage: { type: String, trim: true, maxlength: 300, default: "" },
  },
  { _id: false }
);

// Trading rules for this journal. `null` means never set; null fields mean a rule is off.
const journalGuardrailsSchema = new mongoose.Schema(
  {
    stopLossRequired: { type: Boolean, default: false },
    maxDailyLoss: { type: Number, min: 0, default: null },
    maxTradesPerDay: { type: Number, min: 1, default: null },
    maxRiskPerTrade: { type: Number, min: 0, default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const journalSchema = new mongoose.Schema(
  {
    journalName: {
      type: String,
      required: [true, "Journal name is required"],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    // Live journals track actual execution; backtest journals analyze historical/simulated setups.
    mode: { type: String, enum: ["live", "backtest"], default: "live", index: true },
    // ISO 4217 code every amount in this journal is expressed in. Chosen when the
    // journal is created and immutable afterwards, so existing P&L never changes meaning.
    currency: {
      type: String,
      uppercase: true,
      trim: true,
      default: DEFAULT_CURRENCY,
      immutable: true,
      validate: {
        validator: isValidCurrency,
        message: "Unsupported currency code",
      },
    },
    // Optional account size the trader started this journal with, in the journal's currency. Only used to show returns
    // as a percentage on the Home page. Unlike `currency` it can be edited; null means "not set".
    startingBalance: { type: Number, min: 0, default: null },
    context: {
      type: journalContextSchema,
      default: () => ({}),
    },
    autoLog: {
      type: journalAutoLogSchema,
      default: () => ({}),
    },
    guardrails: {
      type: journalGuardrailsSchema,
      default: null,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

journalSchema.index({ "autoLog.webhookToken": 1 }, { sparse: true, unique: true });

// Optional: journal.populate("trades") works without storing an array
journalSchema.virtual("trades", {
  ref: "Trade",
  localField: "_id",
  foreignField: "journal",
});

export const Journal = mongoose.model("Journal", journalSchema);