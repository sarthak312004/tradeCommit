import mongoose from "mongoose";
import { customFieldSchema } from "./customField.schema.js";

const tradeSchema = new mongoose.Schema(
  {
    date: {
      type: Date,
      required: [true, "Trade date is required"],
    },
    assetName: {
      type: String,
      required: [true, "Asset name is required"],
      trim: true,
    },
    isDraft: {
      type: Boolean,
      default: false,
      index: true,
    },
    clientMutationId: {
      type: String,
      maxlength: [128, "Client mutation ID is too long"],
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required"],
      min: [0, "Quantity must be positive"],
    },
    direction: {
      type: String,
      enum: ["long", "short"],
      required: [true, "Direction is required"],
    },
    confidence: {
      type: Number,
      min: [0, "Confidence must be between 0 and 100"],
      max: [100, "Confidence must be between 0 and 100"],
      validate: {
        validator: (value) => value === null || Number.isInteger(value),
        message: "Confidence must be a whole number",
      },
      default: null,
    },
    entryPrice: {
      type: Number,
      required: [true, "Entry price is required"],
    },
    exitPrice: {
      type: Number, // optional: empty means the trade is still open
    },
    stopLoss: {
      type: Number, // optional: initial stop, used to compute risk and the R multiple
      min: [0, "Stop loss must be positive"],
    },
    analysis: {
      type: String, // sanitized HTML from the rich text editor
      default: "",
    },
    images: {
      type: [String],
      default: [],
      validate: {
        validator: (value) => Array.isArray(value) && value.every((item) => typeof item === "string"),
        message: "Images must be a list of strings",
      },
    },

    customFields: {
      type: [customFieldSchema],
      default: [],
    },

    // set by the backend, never sent from the form
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    journal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Journal",
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

tradeSchema.index({ journal: 1, date: -1 });
tradeSchema.index(
  { journal: 1, owner: 1, clientMutationId: 1 },
  { name: "trade_client_mutation_unique", unique: true, partialFilterExpression: { clientMutationId: { $type: "string" } } }
);

tradeSchema.virtual("status").get(function () {
  return this.exitPrice == null ? "open" : "closed";
});

tradeSchema.virtual("pnl").get(function () {
  if (this.exitPrice == null) return null;
  const diff = this.exitPrice - this.entryPrice;
  return (this.direction === "short" ? -diff : diff) * this.quantity;
});

export const Trade = mongoose.model("Trade", tradeSchema);