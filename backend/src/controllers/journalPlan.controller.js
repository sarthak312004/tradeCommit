import mongoose from "mongoose";
import { Journal } from "../models/journal.models.js";
import { PlanEntry } from "../models/planEntry.models.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { assertOwnedResourceWritable } from "../utils/readOnlyResources.js";
import { isValidPlanDateKey, isWeeklyPlanStart, parsePlanScope } from "../utils/planScope.js";
import { deleteImagesFromCloudinary, uploadOnCloudinary } from "../utils/cloudinary.js";
import { ONBOARDING_ACTION, recordOnboardingActionSafely } from "../utils/onboardingProgress.js";

const imageUrlsFromHtml = (html = "") =>
  [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((match) => match[1].trim()).filter(Boolean);

const entryImages = (entry) => [...new Set([
  ...(Array.isArray(entry.images) ? entry.images : []),
  ...imageUrlsFromHtml(entry.content),
])];

const removedImagesFromBody = (body) =>
  Array.isArray(body?.removedImages) ? body.removedImages.filter((url) => typeof url === "string") : [];

const serializeEntry = (entry) => ({
  id: String(entry._id),
  journalId: String(entry.journal),
  date: entry.date,
  scope: entry.scope || "day",
  title: entry.title,
  content: entry.content ?? "",
  images: Array.isArray(entry.images) ? entry.images : [],
  ...(entry.clientMutationId ? { clientMutationId: entry.clientMutationId } : {}),
  createdAt: new Date(entry.createdAt).toISOString(),
  updatedAt: new Date(entry.updatedAt).toISOString(),
});

const findOwnedJournal = async (req) => {
  const { journalId } = req.params;
  if (!mongoose.isValidObjectId(journalId)) throw new ApiError(400, "A valid journal ID is required");
  const journal = await Journal.findOne({ _id: journalId, owner: req.user._id });
  if (!journal) throw new ApiError(404, "Journal not found");
  return journal;
};

const parseEntryPayload = (body, currentScope = "day") => {
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const date = typeof body?.date === "string" ? body.date.trim() : "";
  const content = typeof body?.content === "string" ? body.content : "";
  const clientMutationId = body?.clientMutationId;
  const scope = parsePlanScope(body?.scope, currentScope);

  if (!title) throw new ApiError(400, "Plan title is required");
  if (title.length > 120) throw new ApiError(400, "Plan title can be at most 120 characters");
  if (!isValidPlanDateKey(date)) throw new ApiError(400, "A valid plan date is required");
  if (scope === "week" && !isWeeklyPlanStart(date)) {
    throw new ApiError(400, "A weekly plan must start on a Monday");
  }
  if (clientMutationId !== undefined && (
    typeof clientMutationId !== "string" ||
    clientMutationId.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(clientMutationId)
  )) {
    throw new ApiError(400, "A valid client mutation ID is required");
  }

  return {
    title,
    date,
    scope,
    content: content.trim(),
    images: [...new Set(imageUrlsFromHtml(content))],
    ...(clientMutationId ? { clientMutationId } : {}),
  };
};

const imageFoldersFor = (entry, journalId) => [
  `trading-journal/${journalId}/plans`,
  ...(entry?.planner ? [`trade-planner/${entry.planner}`] : []),
];

const deletePlanImages = (urls, entry, journalId) => {
  for (const folder of imageFoldersFor(entry, journalId)) {
    void deleteImagesFromCloudinary(urls, folder);
  }
};

export const getJournalPlans = asyncHandler(async (req, res) => {
  const journal = await findOwnedJournal(req);
  const entries = await PlanEntry.find({ journal: journal._id, owner: req.user._id })
    .sort({ date: 1, createdAt: 1 });
  return res.status(200).json(new ApiResponse(200, entries.map(serializeEntry), "Plans fetched successfully"));
});

export const createJournalPlan = asyncHandler(async (req, res) => {
  const journal = await findOwnedJournal(req);
  await assertOwnedResourceWritable({
    user: req.user,
    Model: Journal,
    resource: journal,
    limitKey: "maxJournals",
    feature: "readonly_journal",
  });

  const parsed = parseEntryPayload(req.body);
  let entry = parsed.clientMutationId
    ? await PlanEntry.findOne({ journal: journal._id, owner: req.user._id, clientMutationId: parsed.clientMutationId })
    : null;
  let wasCreated = false;
  if (!entry) {
    try {
      entry = await PlanEntry.create({ ...parsed, owner: req.user._id, journal: journal._id });
      wasCreated = true;
    } catch (error) {
      if (error?.code !== 11000 || !parsed.clientMutationId) throw error;
      entry = await PlanEntry.findOne({ journal: journal._id, owner: req.user._id, clientMutationId: parsed.clientMutationId });
      if (!entry) throw error;
    }
  }
  const previousImages = wasCreated ? [] : entryImages(entry);
  if (!wasCreated) {
    Object.assign(entry, parsed);
    await entry.save();
  }
  if (wasCreated) {
    await recordOnboardingActionSafely(req.user._id, ONBOARDING_ACTION.PLAN_CREATED, "journal plan creation");
  }
  const retainedImages = new Set(parsed.images);
  deletePlanImages(
    [
      ...previousImages.filter((url) => !retainedImages.has(url)),
      ...removedImagesFromBody(req.body).filter((url) => !retainedImages.has(url)),
    ],
    entry,
    journal._id
  );
  const status = wasCreated ? 201 : 200;
  return res.status(status).json(new ApiResponse(status, serializeEntry(entry), wasCreated ? "Plan saved successfully" : "Plan already saved"));
});

export const updateJournalPlan = asyncHandler(async (req, res) => {
  const journal = await findOwnedJournal(req);
  await assertOwnedResourceWritable({
    user: req.user,
    Model: Journal,
    resource: journal,
    limitKey: "maxJournals",
    feature: "readonly_journal",
  });

  const { entryId } = req.params;
  if (!mongoose.isValidObjectId(entryId)) throw new ApiError(400, "A valid plan ID is required");
  const entry = await PlanEntry.findOne({ _id: entryId, journal: journal._id, owner: req.user._id });
  if (!entry) throw new ApiError(404, "Plan not found");

  const previousImages = entryImages(entry);
  const parsed = parseEntryPayload(req.body, entry.scope || "day");
  const retainedImages = new Set(parsed.images);
  Object.assign(entry, parsed);
  await entry.save();

  deletePlanImages(
    [
      ...previousImages.filter((url) => !retainedImages.has(url)),
      ...removedImagesFromBody(req.body).filter((url) => !retainedImages.has(url)),
    ],
    entry,
    journal._id
  );
  return res.status(200).json(new ApiResponse(200, serializeEntry(entry), "Plan updated successfully"));
});

export const deleteJournalPlan = asyncHandler(async (req, res) => {
  const journal = await findOwnedJournal(req);
  await assertOwnedResourceWritable({
    user: req.user,
    Model: Journal,
    resource: journal,
    limitKey: "maxJournals",
    feature: "readonly_journal",
  });

  const { entryId } = req.params;
  if (!mongoose.isValidObjectId(entryId)) throw new ApiError(400, "A valid plan ID is required");
  const entry = await PlanEntry.findOneAndDelete({ _id: entryId, journal: journal._id, owner: req.user._id });
  if (!entry) throw new ApiError(404, "Plan not found");

  deletePlanImages(entryImages(entry), entry, journal._id);
  return res.status(200).json(new ApiResponse(200, { entryId }, "Plan deleted successfully"));
});

export const uploadJournalPlanImage = asyncHandler(async (req, res) => {
  const journal = await findOwnedJournal(req);
  await assertOwnedResourceWritable({
    user: req.user,
    Model: Journal,
    resource: journal,
    limitKey: "maxJournals",
    feature: "readonly_journal",
  });
  if (!req.file) throw new ApiError(400, "An image file is required");

  const uploaded = await uploadOnCloudinary(req.file.buffer, `trading-journal/${journal._id}/plans`);
  return res.status(201).json(new ApiResponse(201, { url: uploaded.secure_url }, "Image uploaded successfully"));
});
