import mongoose from "mongoose";
import { Journal } from "../models/journal.models.js";
import { Trade } from "../models/trade.models.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertOwnedResourceWritable } from "../utils/readOnlyResources.js";
import { deleteImagesFromCloudinary, uploadOnCloudinary } from "../utils/cloudinary.js";
import { parseCustomFields } from "../utils/customFields.js";
import { recordNewTrade } from "../utils/mentorProgress.js";
import {
  ONBOARDING_ACTION,
  reconcileOnboardingActionsSafely,
  recordOnboardingActionSafely,
} from "../utils/onboardingProgress.js";

const serializeTrade = (trade) => {
  const direction = trade.direction === "long" ? "Long" : "Short";
  const numericQuantity = Number(trade.quantity ?? 0);
  const quantity = trade.isDraft && numericQuantity === 0 ? "" : numericQuantity;
  const entryPrice = trade.isDraft && Number(trade.entryPrice) === 0 ? "" : trade.entryPrice;

  return {
    id: String(trade._id),
    symbol: trade.assetName,
    assetName: trade.assetName,
    date: trade.date ? new Date(trade.date).toISOString().slice(0, 10) : "",
    quantity,
    qty: quantity,
    direction,
    confidence: trade.confidence ?? null,
    side: direction,
    entry: entryPrice,
    entryPrice,
    exit: trade.exitPrice ?? "",
    exitPrice: trade.exitPrice ?? "",
    stopLoss: trade.stopLoss ?? "",
    analysis: trade.analysis ?? "",
    images: Array.isArray(trade.images) ? trade.images : [],
    isDraft: trade.isDraft === true,
    ...(trade.clientMutationId ? { clientMutationId: trade.clientMutationId } : {}),
    customFields: Array.isArray(trade.customFields)
      ? trade.customFields.map(({ key, label, type, value, options }) => ({ key, label, type, value, ...(options ? { options } : {}) }))
      : [],
    status: trade.isDraft ? "Draft" : trade.exitPrice == null ? "Open" : "Closed",
    pnl: trade.isDraft ? null : trade.exitPrice == null ? "$0" : `$${((trade.exitPrice - trade.entryPrice) * (trade.direction === "short" ? -1 : 1) * numericQuantity).toFixed(2)}`,
    createdAt: trade.createdAt ? new Date(trade.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: trade.updatedAt ? new Date(trade.updatedAt).toISOString() : new Date().toISOString(),
  };
};

const imageUrlsFromHtml = (html = "") =>
  [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((match) => match[1].trim()).filter(Boolean);

const getTradeImages = (trade) => [...new Set([
  ...(Array.isArray(trade.images) ? trade.images : []),
  ...imageUrlsFromHtml(trade.analysis),
])];

const removedImageUrlsFromBody = (body) =>
  Array.isArray(body?.removedImages) ? body.removedImages.filter((url) => typeof url === "string") : [];

export const parseTradePayload = (body) => {
  const fullBody = body ?? {};
  const rawDirection = fullBody.direction ?? fullBody.side ?? "Long";
  const direction = String(rawDirection).toLowerCase();
  const assetName = typeof fullBody.assetName === "string" ? fullBody.assetName : typeof fullBody.symbol === "string" ? fullBody.symbol : "";
  const date = fullBody.date ?? new Date().toISOString().slice(0, 10);
  const quantity = Number(fullBody.quantity ?? fullBody.qty ?? 0);
  const entryPrice = Number(fullBody.entry ?? fullBody.entryPrice ?? 0);
  const exitPrice = fullBody.exit ?? fullBody.exitPrice ?? "";
  const stopLoss = fullBody.stopLoss ?? "";
  const analysis = typeof fullBody.analysis === "string" ? fullBody.analysis : "";
  const isDraft = fullBody.isDraft === true;
  const hasConfidence = Object.prototype.hasOwnProperty.call(fullBody, "confidence");
  const clientMutationId = fullBody.clientMutationId;
  const imagesFromBody = Array.isArray(fullBody.images) ? fullBody.images : [];
  const extractedImages = Array.from(new Set(imageUrlsFromHtml(analysis)
    .concat(imagesFromBody.filter((image) => typeof image === "string" && image.trim()))
    .map((image) => image.trim())
    .filter(Boolean)));

  if (!Number.isFinite(quantity) || quantity < 0 || (!isDraft && quantity <= 0)) {
    throw new ApiError(400, "Quantity must be greater than zero");
  }
  if (!Number.isFinite(entryPrice) || entryPrice < 0) {
    throw new ApiError(400, "Entry price must be a valid non-negative number");
  }
  if (!date || Number.isNaN(Date.parse(date))) {
    throw new ApiError(400, "A valid trade date is required");
  }
  if (!assetName.trim()) {
    throw new ApiError(400, "Asset name is required");
  }
  if (!["long", "short"].includes(direction)) {
    throw new ApiError(400, "Direction must be long or short");
  }
  let confidence = null;
  const rawConfidence = typeof fullBody.confidence === "string" ? fullBody.confidence.trim() : fullBody.confidence;
  if (hasConfidence && rawConfidence !== null && rawConfidence !== "") {
    if (typeof fullBody.confidence !== "number" && typeof fullBody.confidence !== "string") {
      throw new ApiError(400, "Confidence must be a whole number between 0 and 100");
    }
    confidence = Number(rawConfidence);
    if (!Number.isInteger(confidence) || confidence < 0 || confidence > 100) {
      throw new ApiError(400, "Confidence must be a whole number between 0 and 100");
    }
  }
  if (clientMutationId !== undefined && (
    typeof clientMutationId !== "string" ||
    clientMutationId.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(clientMutationId)
  )) {
    throw new ApiError(400, "A valid client mutation ID is required");
  }

  // null (not undefined) so that clearing the exit on edit re-opens the trade instead of keeping the old exit
  let parsedExitPrice = null;
  if (exitPrice !== undefined && exitPrice !== null && exitPrice !== "") {
    parsedExitPrice = Number(exitPrice);
    if (!Number.isFinite(parsedExitPrice) || parsedExitPrice < 0) {
      throw new ApiError(400, "Exit price must be a valid non-negative number");
    }
  }

  // null (not undefined) so that clearing the field on edit actually removes the stored stop
  let parsedStopLoss = null;
  if (stopLoss !== undefined && stopLoss !== null && stopLoss !== "") {
    parsedStopLoss = Number(stopLoss);
    if (!Number.isFinite(parsedStopLoss) || parsedStopLoss < 0) {
      throw new ApiError(400, "Stop loss must be a valid non-negative number");
    }
  }

  return {
    date: new Date(date),
    assetName: assetName.trim(),
    quantity,
    direction,
    ...(hasConfidence ? { confidence } : {}),
    entryPrice,
    exitPrice: parsedExitPrice,
    stopLoss: parsedStopLoss,
    analysis: analysis.trim(),
    images: extractedImages,
    isDraft,
    ...(clientMutationId ? { clientMutationId } : {}),
    customFields: parseCustomFields(fullBody.customFields),
  };
};

export const getTradesByJournal = asyncHandler(async (req, res) => {
  const { journalId } = req.params;

  if (!mongoose.isValidObjectId(journalId)) {
    throw new ApiError(400, "A valid journal ID is required");
  }

  const journal = await Journal.findOne({ _id: journalId, owner: req.user._id });
  if (!journal) {
    throw new ApiError(404, "Journal not found");
  }

  const trades = await Trade.find({ journal: journal._id, owner: req.user._id }).sort({ date: -1, createdAt: -1 });

  return res
    .status(200)
    .json(new ApiResponse(200, trades.map(serializeTrade), "Trades fetched successfully"));
});

export const uploadTradeImage = asyncHandler(async (req, res) => {
  const { journalId } = req.params;

  if (!mongoose.isValidObjectId(journalId)) {
    throw new ApiError(400, "A valid journal ID is required");
  }

  const journal = await Journal.findOne({ _id: journalId, owner: req.user._id });
  if (!journal) {
    throw new ApiError(404, "Journal not found");
  }

  await assertOwnedResourceWritable({ user: req.user, Model: Journal, resource: journal, limitKey: "maxJournals", feature: "readonly_journal" });
  if (!req.file) {
    throw new ApiError(400, "An image file is required");
  }
  const uploadedImage = await uploadOnCloudinary(req.file.buffer, `trading-journal/${journalId}`);

  return res
    .status(201)
    .json(new ApiResponse(201, { url: uploadedImage.secure_url }, "Image uploaded successfully"));
});

export const createTrade = asyncHandler(async (req, res) => {
  const { journalId } = req.params;

  if (!mongoose.isValidObjectId(journalId)) {
    throw new ApiError(400, "A valid journal ID is required");
  }

  const journal = await Journal.findOne({
    _id: journalId,
    owner: req.user._id,
  });
  if (!journal) throw new ApiError(404, "Journal not found");
  await assertOwnedResourceWritable({ user: req.user, Model: Journal, resource: journal, limitKey: "maxJournals", feature: "readonly_journal" });
  const parsed = parseTradePayload(req.body);

  let trade = parsed.clientMutationId
    ? await Trade.findOne({ journal: journal._id, owner: req.user._id, clientMutationId: parsed.clientMutationId })
    : null;
  let wasCreated = false;
  let wasDraft = trade?.isDraft === true;
  if (!trade) {
    try {
      trade = await Trade.create({
        ...parsed,
        owner: req.user._id,
        journal: journal._id,
      });
      wasCreated = true;
    } catch (error) {
      if (error?.code !== 11000 || !parsed.clientMutationId) throw error;
      trade = await Trade.findOne({ journal: journal._id, owner: req.user._id, clientMutationId: parsed.clientMutationId });
      if (!trade) throw error;
      wasDraft = trade.isDraft === true;
    }
  }

  const previousImages = wasCreated ? [] : getTradeImages(trade);
  if (!wasCreated) {
    Object.assign(trade, parsed);
    await trade.save();
  }
  const retainedImages = new Set(parsed.images);
  void deleteImagesFromCloudinary(
    [
      ...previousImages.filter((url) => !retainedImages.has(url)),
      ...removedImageUrlsFromBody(req.body).filter((url) => !retainedImages.has(url)),
    ],
    `trading-journal/${journal._id}`
  );

  if ((wasCreated || wasDraft) && !parsed.isDraft) {
    try {
      await recordNewTrade(req.user._id, parsed, trade._id);
    } catch (error) {
      console.error("mentor progress update failed", error);
    }
    await recordOnboardingActionSafely(req.user._id, ONBOARDING_ACTION.TRADE_LOGGED, "trade creation");
  } else if (wasDraft !== parsed.isDraft && parsed.isDraft) {
    await reconcileOnboardingActionsSafely(req.user._id, "trade draft conversion");
  }

  return res
    .status(wasCreated ? 201 : 200)
    .json(new ApiResponse(wasCreated ? 201 : 200, serializeTrade(trade), wasCreated ? "Trade logged successfully" : "Trade already saved"));
});

export const updateTrade = asyncHandler(async (req, res) => {
  const { journalId, tradeId } = req.params;

  if (!mongoose.isValidObjectId(journalId) || !mongoose.isValidObjectId(tradeId)) {
    throw new ApiError(400, "A valid journal and trade ID are required");
  }

  const journal = await Journal.findOne({ _id: journalId, owner: req.user._id });
  if (!journal) {
    throw new ApiError(404, "Journal not found");
  }
  await assertOwnedResourceWritable({ user: req.user, Model: Journal, resource: journal, limitKey: "maxJournals", feature: "readonly_journal" });

  const trade = await Trade.findOne(
    { _id: tradeId, journal: journal._id, owner: req.user._id },
  );
  if (!trade) {
    throw new ApiError(404, "Trade not found");
  }

  const previousImages = getTradeImages(trade);
  const parsed = parseTradePayload(req.body);
  const wasDraft = trade.isDraft === true;
  const retainedImages = new Set(parsed.images);
  Object.assign(trade, parsed);
  await trade.save();

  void deleteImagesFromCloudinary(
    [
      ...previousImages.filter((url) => !retainedImages.has(url)),
      ...removedImageUrlsFromBody(req.body).filter((url) => !retainedImages.has(url)),
    ],
    `trading-journal/${journal._id}`
  );

  if (wasDraft !== trade.isDraft) {
    if (trade.isDraft) {
      await reconcileOnboardingActionsSafely(req.user._id, "trade draft conversion");
    } else {
      try {
        await recordNewTrade(req.user._id, parsed, trade._id);
      } catch (error) {
        console.error("mentor progress update failed", error);
      }
      await recordOnboardingActionSafely(req.user._id, ONBOARDING_ACTION.TRADE_LOGGED, "trade draft completion");
    }
  }

  return res
    .status(200)
    .json(new ApiResponse(200, serializeTrade(trade), "Trade updated successfully"));
});

export const deleteTrade = asyncHandler(async (req, res) => {
  const { journalId, tradeId } = req.params;

  if (!mongoose.isValidObjectId(journalId) || !mongoose.isValidObjectId(tradeId)) {
    throw new ApiError(400, "A valid journal and trade ID are required");
  }

  const journal = await Journal.findOne({ _id: journalId, owner: req.user._id });
  if (!journal) {
    throw new ApiError(404, "Journal not found");
  }
  await assertOwnedResourceWritable({ user: req.user, Model: Journal, resource: journal, limitKey: "maxJournals", feature: "readonly_journal" });

  const trade = await Trade.findOneAndDelete({ _id: tradeId, journal: journal._id, owner: req.user._id });
  if (!trade) {
    throw new ApiError(404, "Trade not found");
  }

  void deleteImagesFromCloudinary(getTradeImages(trade), `trading-journal/${journal._id}`);
  await reconcileOnboardingActionsSafely(req.user._id, "trade deletion");

  return res.status(200).json(new ApiResponse(200, { journalId, tradeId }, "Trade deleted successfully"));
});