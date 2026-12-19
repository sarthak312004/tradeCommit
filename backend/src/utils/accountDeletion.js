import { AiRangeReview } from "../models/aiRangeReview.models.js";
import { AiReview } from "../models/aiReview.models.js";
import { AiUsage } from "../models/aiUsage.models.js";
import { BillingEvent } from "../models/billingEvent.models.js";
import { BugReport } from "../models/bugReport.models.js";
import { EmailVerification } from "../models/emailVerification.models.js";
import { Feedback } from "../models/feedback.models.js";
import { Goal } from "../models/goal.models.js";
import { Journal } from "../models/journal.models.js";
import { MentorProgress } from "../models/mentorProgress.models.js";
import { PlanEntry } from "../models/planEntry.models.js";
import { Planner } from "../models/planner.models.js";
import { Trade } from "../models/trade.models.js";
import { User } from "../models/user.models.js";
import { deleteImagesFromCloudinary } from "./cloudinary.js";
import { headerBackdropFolder } from "../constants/headerBackdrop.js";

export const ownedDeletionFilters = (userId, email) => ({
  owner: { trades: { owner: userId }, planEntries: { owner: userId }, aiReviews: { owner: userId }, aiRangeReviews: { owner: userId }, aiUsage: { owner: userId }, mentorProgress: { owner: userId }, goals: { owner: userId }, journals: { owner: userId }, planners: { owner: userId } },
  user: { feedback: { user: userId }, bugReports: { user: userId } },
  userId: { billingEvents: { userId } },
  email: { emailVerifications: { email } },
  userDocument: { _id: userId },
})

const extractImageUrls = (html = "") => {
  if (typeof html !== "string" || !html) return [];
  return [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((match) => match[1]);
};

export const deleteUserAccount = async (userId) => {
  const [trades, journals, planEntries, planners, user] = await Promise.all([
    Trade.find({ owner: userId }).select("images analysis journal").lean(),
    Journal.find({ owner: userId }).select("_id").lean(),
    PlanEntry.find({ owner: userId }).select("images content planner journal").lean(),
    Planner.find({ owner: userId }).select("_id").lean(),
    User.findById(userId).select("email headerBackdrop").lean(),
  ]);

  if (!user) return false;

  const imageJobs = [];

  if (user.headerBackdrop?.imageUrl) {
    imageJobs.push(deleteImagesFromCloudinary([user.headerBackdrop.imageUrl], headerBackdropFolder(String(userId))));
  }

  for (const journal of journals) {
    const journalTrades = trades.filter((trade) => String(trade.journal) === String(journal._id));
    imageJobs.push(deleteImagesFromCloudinary(
      journalTrades.flatMap((trade) => [...(trade.images ?? []), ...extractImageUrls(trade.analysis)]),
      `trading-journal/${journal._id}`
    ));
  }

  for (const planner of planners) {
    const plannerEntries = planEntries.filter((entry) => String(entry.planner) === String(planner._id) && !entry.journal);
    imageJobs.push(deleteImagesFromCloudinary(
      plannerEntries.flatMap((entry) => [...(entry.images ?? []), ...extractImageUrls(entry.content)]),
      `trade-planner/${planner._id}`
    ));
  }
  for (const journal of journals) {
    const journalPlans = planEntries.filter((entry) => String(entry.journal) === String(journal._id));
    imageJobs.push(deleteImagesFromCloudinary(
      journalPlans.flatMap((entry) => [...(entry.images ?? []), ...extractImageUrls(entry.content)]),
      `trading-journal/${journal._id}/plans`
    ));
    for (const entry of journalPlans) {
      if (entry.planner) {
        imageJobs.push(deleteImagesFromCloudinary(
          [...new Set([...(entry.images ?? []), ...extractImageUrls(entry.content)])],
          `trade-planner/${entry.planner}`
        ));
      }
    }
  }

  const filters = ownedDeletionFilters(userId, user.email)

  const deleteDatabaseRecords = async (session = null) => {
    const options = session ? { session } : {};
    await Trade.deleteMany(filters.owner.trades, options);
    await PlanEntry.deleteMany(filters.owner.planEntries, options);
    await AiReview.deleteMany(filters.owner.aiReviews, options);
    await AiRangeReview.deleteMany(filters.owner.aiRangeReviews, options);
    await AiUsage.deleteMany(filters.owner.aiUsage, options);
    await MentorProgress.deleteMany(filters.owner.mentorProgress, options);
    await Goal.deleteMany(filters.owner.goals, options);
    await Journal.deleteMany(filters.owner.journals, options);
    await Planner.deleteMany(filters.owner.planners, options);
    await Feedback.deleteMany(filters.user.feedback, options);
    await BugReport.deleteMany(filters.user.bugReports, options);
    await BillingEvent.deleteMany(filters.userId.billingEvents, options);
    await EmailVerification.deleteMany(filters.email.emailVerifications, options);
    const deletedUser = await User.findByIdAndDelete(filters.userDocument._id, options);
    return Boolean(deletedUser);
  };

  let deleted = false;
  let session = null;
  try {
    session = await User.startSession();
    await session.withTransaction(async () => {
      deleted = await deleteDatabaseRecords(session);
    });
  } catch (error) {
    const standaloneMongo = error?.code === 20 || /Transaction numbers are only allowed/i.test(error?.message ?? "");
    if (!standaloneMongo) throw error;
    deleted = await deleteDatabaseRecords();
  } finally {
    await session?.endSession();
  }

  await Promise.allSettled(imageJobs);
  return deleted;
};
