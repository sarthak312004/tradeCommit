import { ApiError } from "./ApiError.js";

// Per-journal trading rules. Everything is optional, but at least one rule must be active.
// `null` / false means "rule off". Amounts are in the journal's (immutable) currency.
export const MAX_GUARDRAIL_AMOUNT = 1_000_000_000_000;
export const MAX_TRADES_PER_DAY_LIMIT = 1000;

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isBlank = (value) => value === undefined || value === null || value === "";

const parseAmount = (value, label) => {
  if (isBlank(value)) return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_GUARDRAIL_AMOUNT) {
    throw new ApiError(400, `${label} must be a number greater than 0`);
  }
  return Math.round(parsed * 100) / 100;
};

const parseCount = (value, label) => {
  if (isBlank(value)) return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_TRADES_PER_DAY_LIMIT) {
    throw new ApiError(400, `${label} must be a whole number from 1 to ${MAX_TRADES_PER_DAY_LIMIT}`);
  }
  return parsed;
};

/** Returns `null` (clear all guardrails) or a clean guardrails object. Throws ApiError(400) on bad input. */
export const parseGuardrails = (raw) => {
  if (raw === null) return null;
  if (!isPlainObject(raw)) throw new ApiError(400, "Guardrails must be an object");

  if (raw.stopLossRequired !== undefined && typeof raw.stopLossRequired !== "boolean") {
    throw new ApiError(400, "Stop loss rule must be true or false");
  }

  const parsed = {
    stopLossRequired: raw.stopLossRequired === true,
    maxDailyLoss: parseAmount(raw.maxDailyLoss, "Max daily loss"),
    maxTradesPerDay: parseCount(raw.maxTradesPerDay, "Max trades per day"),
    maxRiskPerTrade: parseAmount(raw.maxRiskPerTrade, "Max risk per trade"),
  };

  if (!parsed.stopLossRequired && parsed.maxDailyLoss === null && parsed.maxTradesPerDay === null && parsed.maxRiskPerTrade === null) {
    throw new ApiError(400, "Turn on at least one guardrail");
  }
  return parsed;
};

export const serializeGuardrails = (guardrails) => {
  if (!guardrails) return null;
  return {
    stopLossRequired: Boolean(guardrails.stopLossRequired),
    maxDailyLoss: guardrails.maxDailyLoss ?? null,
    maxTradesPerDay: guardrails.maxTradesPerDay ?? null,
    maxRiskPerTrade: guardrails.maxRiskPerTrade ?? null,
    updatedAt: guardrails.updatedAt ? new Date(guardrails.updatedAt).toISOString() : null,
  };
};
