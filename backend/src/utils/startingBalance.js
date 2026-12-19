import { ApiError } from "./ApiError.js";

export const MAX_STARTING_BALANCE = 1_000_000_000_000;

/**
 * A journal's optional starting balance, in the journal's own currency.
 * `null` or "" clears it; otherwise a number greater than 0, rounded to cents. Throws ApiError(400) on anything else.
 */
export const parseStartingBalance = (raw) => {
  if (raw === null || raw === "") return null;
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_STARTING_BALANCE) {
    throw new ApiError(400, "Starting balance must be a number greater than 0");
  }
  return Math.round(parsed * 100) / 100;
};
