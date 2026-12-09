import mongoose from "mongoose";
import { Planner } from "../models/planner.models.js";
import { User } from "../models/user.models.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendOtpEmail } from "../utils/mailer.js";
import { deleteImagesFromCloudinary, uploadOnCloudinary } from "../utils/cloudinary.js";
import { HEADER_SCENE_IDS, headerBackdropFolder } from "../constants/headerBackdrop.js";
import { resolveMusicChanges, toMusicPreferences } from "../utils/musicLinks.js";
import { clearAuthCookies } from "../utils/authCookies.js";
import { deleteUserAccount } from "../utils/accountDeletion.js";
import { getDodoClient } from "../utils/dodoClient.js";
import { getEffectivePlan, getEntitlements, isPlanBillingEnabled, planState } from "../utils/entitlements.js";
import {
  DEMO_FLYWHEEL_STEPS,
  PLANNER_WALKTHROUGH_STEPS,
  createUpdateDemoFlywheelHandler,
  restoreLegacyOnboardingGuide,
  toDemoFlywheel,
} from "../utils/onboardingProgress.js";
import {
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  RESET_TOKEN_TTL_MS,
  buildOtpRecord,
  canSendOtp,
  generateOtp,
  generateProofToken,
  hashProofToken,
  isOtpMatch,
  isProofTokenMatch,
  retryAfterSeconds,
} from "../utils/otp.js";
import { USERNAME_PATTERN, sendSession } from "./user.controller.js";

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72; // bcrypt ignores everything after 72 bytes

const MAX_FULLNAME_LENGTH = 80;

const SESSION_EXPIRED = "Your verification expired. Please start again.";
const FOCUS_THEMES = new Set(["sage", "ocean", "amber"]);
const GUIDE_STATUSES = new Set(["pending", "in_progress", "completed", "skipped"]);
const GUIDE_STEPS = new Set(["planner", "create-journal", "journal-context", "journal-execution", "ai-mentor"]);
const PLANNER_GUIDE_STATUSES = new Set(["in_progress", "completed", "skipped"]);

// What the client gets for the header picture: always a complete, valid object.
const toHeaderBackdrop = (user) => {
  const saved = user?.headerBackdrop;
  if (saved?.mode === "scene" && HEADER_SCENE_IDS.includes(saved.scene)) return { mode: "scene", scene: saved.scene, imageUrl: null };
  if (saved?.mode === "image" && saved.imageUrl) return { mode: "image", scene: null, imageUrl: saved.imageUrl };
  return { mode: "none", scene: null, imageUrl: null };
};

const toFocusPreferences = (user) => ({
  ...toMusicPreferences(user?.focusPreferences),
  focusTheme: FOCUS_THEMES.has(user?.focusPreferences?.focusTheme) ? user.focusPreferences.focusTheme : "sage",
});

const toOnboardingGuide = (guide) => guide ? ({
  status: guide.guideStatus,
  step: guide.step,
  actions: Array.isArray(guide.actions) ? guide.actions : [],
  workflowCompletedAt: guide.workflowCompletedAt ? new Date(guide.workflowCompletedAt).toISOString() : null,
  updatedAt: guide.updatedAt ? new Date(guide.updatedAt).toISOString() : null,
}) : null;

const toPlannerWalkthrough = (walkthrough) => walkthrough ? ({
  status: walkthrough.status,
  step: walkthrough.step,
  plannerId: String(walkthrough.planner),
  updatedAt: walkthrough.updatedAt ? new Date(walkthrough.updatedAt).toISOString() : null,
}) : null;

// the old picture is only removed after the new choice is saved, and a failed delete never fails the request
const discardHeaderImage = (imageUrl, userId) => {
  if (imageUrl) void deleteImagesFromCloudinary([imageUrl], headerBackdropFolder(userId));
};

// PUT /api/v1/auth/header-backdrop   { mode: "none" } | { mode: "scene", scene }
// (a picture goes through POST /header-backdrop/image instead)
export const setHeaderBackdrop = asyncHandler(async (req, res) => {
  const mode = req.body?.mode;
  let next;
  if (mode === "none") {
    next = { mode: "none", scene: null, imageUrl: null };
  } else if (mode === "scene") {
    if (!HEADER_SCENE_IDS.includes(req.body?.scene)) throw new ApiError(400, "Choose one of the available scenes");
    next = { mode: "scene", scene: req.body.scene, imageUrl: null };
  } else {
    throw new ApiError(400, "Choose a scene, or remove the background");
  }

  const user = await User.findById(req.user._id).select("headerBackdrop");
  if (!user) throw new ApiError(404, "User not found");
  const previousImage = user.headerBackdrop?.imageUrl;

  await User.updateOne({ _id: user._id }, { $set: { headerBackdrop: next } });
  discardHeaderImage(previousImage, user._id);

  return res.status(200).json(new ApiResponse(200, { headerBackdrop: next }, "Header background saved"));
});

// PUT /api/v1/auth/focus-preferences { focusTheme, musicProvider?, spotifyUrl?, youtubeUrl? }
// The saved playlist (one per account) is validated and canonicalized in utils/musicLinks.js; only the signed-in
// user's own document is ever written. `musicProvider: ""` removes the playlist.
export const setFocusPreferences = asyncHandler(async (req, res) => {
  const focusTheme = req.body?.focusTheme;
  if (!FOCUS_THEMES.has(focusTheme)) throw new ApiError(400, "Choose a valid focus theme");

  const music = resolveMusicChanges(req.body);
  if (!music.ok) throw new ApiError(400, music.message);

  const $set = { "focusPreferences.focusTheme": focusTheme };
  for (const [field, value] of Object.entries(music.changes)) $set[`focusPreferences.${field}`] = value;

  const updated = await User.findByIdAndUpdate(req.user._id, { $set }, { new: true, projection: "focusPreferences" });
  if (!updated) throw new ApiError(404, "User not found");

  return res.status(200).json(new ApiResponse(200, { focusPreferences: toFocusPreferences(updated) }, "Focus preferences saved"));
});

// POST /api/v1/auth/header-backdrop/image   multipart, field "image"
export const uploadHeaderBackdropImage = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, "Choose an image to upload");

  const user = await User.findById(req.user._id).select("headerBackdrop");
  if (!user) throw new ApiError(404, "User not found");
  const previousImage = user.headerBackdrop?.imageUrl;

  const uploaded = await uploadOnCloudinary(req.file.buffer, headerBackdropFolder(user._id));
  const next = { mode: "image", scene: null, imageUrl: uploaded.secure_url };

  try {
    await User.updateOne({ _id: user._id }, { $set: { headerBackdrop: next } });
  } catch (error) {
    discardHeaderImage(uploaded.secure_url, user._id); // don't leave an orphan behind
    throw error;
  }
  discardHeaderImage(previousImage, user._id);

  return res.status(201).json(new ApiResponse(201, { headerBackdrop: next }, "Header picture saved"));
});

// GET /api/v1/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!user) throw new ApiError(404, "User not found");

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        fullname: user.fullname ?? "",
        username: user.username,
        email: user.email,
        hasPassword: Boolean(user.password), // false for Google-only accounts: the dialog says "Set" instead of "Reset"
        onboardingCompleted: user.onboardingCompleted !== false,
        onboardingTradingStyle: user.onboardingTradingStyle ?? null,
        onboardingGuide: toOnboardingGuide(user.onboardingGuide),
        plannerWalkthrough: toPlannerWalkthrough(user.plannerWalkthrough),
        demoFlywheel: toDemoFlywheel(user.demoFlywheel),
        createdAt: user.createdAt,
        headerBackdrop: toHeaderBackdrop(user),
        focusPreferences: toFocusPreferences(user),
        plan: getEffectivePlan(user),
        planState: planState(user),
        planBillingEnabled: isPlanBillingEnabled(),
        entitlements: getEntitlements(user),
      },
      "Profile fetched"
    )
  );
});


// PATCH /api/v1/auth/profile   { fullname?, username? }
// Sign-up no longer asks for these, so this is where they are added and edited. Only the signed-in user's own
// document is touched (the id comes from req.user, never from the body).
export const updateProfile = asyncHandler(async (req, res) => {
  const { fullname, username } = req.body ?? {};
  const changes = {};

  if (fullname !== undefined) {
    if (typeof fullname !== "string") throw new ApiError(400, "Enter a valid name");
    const cleaned = fullname.trim().replace(/\s+/g, " ");
    if (cleaned.length > MAX_FULLNAME_LENGTH) throw new ApiError(400, "Name is too long");
    changes.fullname = cleaned;
  }

  if (username !== undefined) {
    const cleaned = typeof username === "string" ? username.trim().toLowerCase() : "";
    if (!USERNAME_PATTERN.test(cleaned)) {
      throw new ApiError(400, "Username must be 3-20 characters: letters, numbers or underscores");
    }
    changes.username = cleaned;
  }

  if (!Object.keys(changes).length) throw new ApiError(400, "Nothing to update");

  if (changes.username && (await User.exists({ username: changes.username, _id: { $ne: req.user._id } }))) {
    throw new ApiError(409, "That username is taken. Try another one.");
  }

  let updated;
  try {
    updated = await User.findByIdAndUpdate(req.user._id, { $set: changes }, { new: true, projection: "fullname username" });
  } catch (error) {
    // two people picking the same name at once: the unique index decides
    if (error?.code === 11000) throw new ApiError(409, "That username is taken. Try another one.");
    throw error;
  }
  if (!updated) throw new ApiError(404, "User not found");

  return res
    .status(200)
    .json(new ApiResponse(200, { fullname: updated.fullname ?? "", username: updated.username }, "Profile updated"));
});


// POST /api/v1/auth/onboarding/complete
export const completeOnboarding = asyncHandler(async (req, res) => {
  const allowedStyles = new Set(["intraday", "swing", "position", "hybrid"])
  const tradingStyle = typeof req.body?.tradingStyle === "string" ? req.body.tradingStyle : ""
  if (!allowedStyles.has(tradingStyle)) throw new ApiError(400, "Choose a valid trading style")

  const now = new Date()
  let user = await User.findOneAndUpdate(
    { _id: req.user._id, onboardingCompleted: false },
    {
      $set: {
        onboardingCompleted: true,
        onboardingTradingStyle: tradingStyle,
        onboardingGuide: {
          guideStatus: "pending",
          step: "planner",
          actions: [],
          workflowCompletedAt: null,
          updatedAt: now,
        },
        demoFlywheel: {
          status: "pending",
          step: DEMO_FLYWHEEL_STEPS[0],
          updatedAt: now,
        },
      },
    },
    { new: true }
  )
  if (!user) user = await User.findById(req.user._id).select("onboardingCompleted onboardingTradingStyle onboardingGuide demoFlywheel");
  if (!user) throw new ApiError(404, "User not found")

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        onboardingCompleted: true,
        tradingStyle: user.onboardingTradingStyle ?? tradingStyle,
        onboardingGuide: toOnboardingGuide(user.onboardingGuide),
        demoFlywheel: toDemoFlywheel(user.demoFlywheel),
      },
      "Onboarding completed"
    )
  )
})

export const updateOnboardingGuide = asyncHandler(async (req, res) => {
  const { status, step } = req.body ?? {};
  if (!GUIDE_STATUSES.has(status) || !GUIDE_STEPS.has(step)) {
    throw new ApiError(400, "Choose a valid onboarding guide status and step");
  }

  const saveExistingGuide = () => User.findOneAndUpdate(
    { _id: req.user._id, onboardingGuide: { $ne: null } },
    {
      $set: {
        "onboardingGuide.guideStatus": status,
        "onboardingGuide.step": step,
        "onboardingGuide.updatedAt": new Date(),
      },
    },
    { new: true, projection: "onboardingGuide" }
  );
  let user = await saveExistingGuide();
  if (!user) user = await restoreLegacyOnboardingGuide(req.user._id, { status, step });
  if (!user) user = await saveExistingGuide();
  if (!user) throw new ApiError(409, "Onboarding guide is not available for this account");

  return res.status(200).json(
    new ApiResponse(200, { onboardingGuide: toOnboardingGuide(user.onboardingGuide) }, "Onboarding guide saved")
  );
});

export const updatePlannerWalkthrough = asyncHandler(async (req, res) => {
  const { plannerId, status, step } = req.body ?? {};
  if (!mongoose.isValidObjectId(plannerId)) throw new ApiError(400, "A valid planner ID is required");
  if (!PLANNER_GUIDE_STATUSES.has(status) || !PLANNER_WALKTHROUGH_STEPS.includes(step)) {
    throw new ApiError(400, "Choose a valid Planner walkthrough status and step");
  }

  const planner = await Planner.findOne({ _id: plannerId, owner: req.user._id }).select("_id");
  if (!planner) throw new ApiError(404, "Planner not found");

  const filter = {
    _id: req.user._id,
    "plannerWalkthrough.planner": planner._id,
    "plannerWalkthrough.status": { $nin: ["completed", "skipped"] },
  };
  let user = await User.findOneAndUpdate(
    filter,
    {
      $set: {
        "plannerWalkthrough.status": status,
        "plannerWalkthrough.step": step,
        "plannerWalkthrough.updatedAt": new Date(),
      },
    },
    { new: true, projection: "plannerWalkthrough" }
  );

  if (!user) {
    user = await User.findById(req.user._id).select("plannerWalkthrough");
    if (!user) throw new ApiError(404, "User not found");
    if (String(user?.plannerWalkthrough?.planner) !== String(planner._id)) {
      throw new ApiError(409, "Planner walkthrough is not available for this planner");
    }
  }

  return res.status(200).json(
    new ApiResponse(200, { plannerWalkthrough: toPlannerWalkthrough(user.plannerWalkthrough) }, "Planner walkthrough saved")
  );
});

export const updateDemoFlywheel = createUpdateDemoFlywheelHandler();

// ---- Changing the password is three steps, all for the logged-in user, and the code only ever goes to their own email --------
//   1. POST /auth/password/send-otp    {}                           -> emails a 6-digit code
//   2. POST /auth/password/verify-otp  { otp }                      -> { resetToken } (proof the code was right)
//   3. POST /auth/password/reset       { resetToken, newPassword }  -> updates the password

export const sendPasswordResetOtp = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+passwordReset");
  if (!user) throw new ApiError(404, "User not found");

  if (!canSendOtp(user.passwordReset)) {
    // a code went out a moment ago: don't send another, just tell the client how long to wait
    return res
      .status(200)
      .json(new ApiResponse(200, { email: user.email, sent: false, retryAfter: retryAfterSeconds(user.passwordReset) }, "A code was just sent"));
  }

  const otp = generateOtp();
  await User.updateOne({ _id: user._id }, { $set: { passwordReset: buildOtpRecord(otp, user.email) } });

  try {
    await sendOtpEmail({ to: user.email, name: user.fullname, otp, purpose: "password-reset" });
  } catch (error) {
    await User.updateOne({ _id: user._id }, { $unset: { passwordReset: 1 } }); // no cooldown for an email that never left
    throw error;
  }

  return res
    .status(200)
    .json(new ApiResponse(200, { email: user.email, sent: true, retryAfter: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000) }, "Verification code sent"));
});

export const verifyPasswordResetOtp = asyncHandler(async (req, res) => {
  const raw = req.body?.otp;
  const code = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) {
    throw new ApiError(400, `Enter the ${OTP_LENGTH}-digit code`);
  }

  const user = await User.findById(req.user._id).select("+passwordReset");
  const record = user?.passwordReset;

  if (!record?.hash || record.verifiedAt) {
    throw new ApiError(400, "Invalid or expired code. Request a new one.");
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    throw new ApiError(400, "This code has expired. Request a new one.");
  }
  if ((record.attempts ?? 0) >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, "Too many incorrect attempts. Request a new code.");
  }
  if (!isOtpMatch(code, user.email, record.hash)) {
    await User.updateOne({ _id: user._id }, { $inc: { "passwordReset.attempts": 1 } });
    throw new ApiError(400, "Incorrect code. Please try again.");
  }

  const resetToken = generateProofToken();
  // matching on the stored hash makes the code single-use even if two requests race
  const accepted = await User.updateOne(
    { _id: user._id, "passwordReset.hash": record.hash, "passwordReset.verifiedAt": { $exists: false } },
    {
      $set: {
        "passwordReset.verifiedAt": new Date(),
        "passwordReset.tokenHash": hashProofToken(resetToken),
        "passwordReset.tokenExpiresAt": new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
      $unset: { "passwordReset.hash": 1 },
    }
  );
  if (accepted.modifiedCount !== 1) throw new ApiError(400, "Invalid or expired code. Request a new one.");

  return res.status(200).json(new ApiResponse(200, { resetToken }, "Code verified"));
});

// ---- Permanent account deletion is email-verified and single-use ----------------
//   1. POST /auth/account/send-otp       {} -> sends a code to the signed-in user's own email
//   2. POST /auth/account/verify-otp     { otp } -> returns a short-lived deletionToken
//   3. POST /auth/account/delete         { deletionToken, confirmation } -> deletes this owner only

export const sendAccountDeletionOtp = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select("+accountDeletion");
  if (!user) throw new ApiError(404, "User not found");

  if (!canSendOtp(user.accountDeletion)) {
    return res.status(200).json(new ApiResponse(200, {
      email: user.email,
      sent: false,
      retryAfter: retryAfterSeconds(user.accountDeletion),
    }, "A code was just sent"));
  }

  const otp = generateOtp();
  await User.updateOne({ _id: user._id }, { $set: { accountDeletion: buildOtpRecord(otp, user.email) } });

  try {
    await sendOtpEmail({ to: user.email, name: user.fullname, otp, purpose: "account-deletion" });
  } catch (error) {
    await User.updateOne({ _id: user._id }, { $unset: { accountDeletion: 1 } });
    throw error;
  }

  return res.status(200).json(new ApiResponse(200, {
    email: user.email,
    sent: true,
    retryAfter: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
  }, "Account deletion code sent"));
});

export const verifyAccountDeletionOtp = asyncHandler(async (req, res) => {
  const raw = req.body?.otp;
  const code = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() : "";
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) {
    throw new ApiError(400, `Enter the ${OTP_LENGTH}-digit code`);
  }

  const user = await User.findById(req.user._id).select("+accountDeletion");
  const record = user?.accountDeletion;
  if (!record?.hash || record.verifiedAt) {
    throw new ApiError(400, "Invalid or expired code. Request a new one.");
  }
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    throw new ApiError(400, "This code has expired. Request a new one.");
  }
  if ((record.attempts ?? 0) >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, "Too many incorrect attempts. Request a new code.");
  }
  if (!isOtpMatch(code, user.email, record.hash)) {
    await User.updateOne({ _id: user._id }, { $inc: { "accountDeletion.attempts": 1 } });
    throw new ApiError(400, "Incorrect code. Please try again.");
  }

  const deletionToken = generateProofToken();
  const accepted = await User.updateOne(
    { _id: user._id, "accountDeletion.hash": record.hash, "accountDeletion.verifiedAt": { $exists: false } },
    {
      $set: {
        "accountDeletion.verifiedAt": new Date(),
        "accountDeletion.tokenHash": hashProofToken(deletionToken),
        "accountDeletion.tokenExpiresAt": new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
      $unset: { "accountDeletion.hash": 1 },
    }
  );
  if (accepted.modifiedCount !== 1) throw new ApiError(400, "Invalid or expired code. Request a new one.");

  return res.status(200).json(new ApiResponse(200, { deletionToken }, "Code verified"));
});

export const deleteAccount = asyncHandler(async (req, res) => {
  const { deletionToken, confirmation } = req.body ?? {};
  if (typeof deletionToken !== "string" || !deletionToken) {
    throw new ApiError(410, "Email verification expired. Request a new code.");
  }
  if (confirmation !== "DELETE") {
    throw new ApiError(400, 'Type DELETE to confirm permanent account deletion');
  }

  const user = await User.findById(req.user._id).select("+accountDeletion +billingSubscriptionId");
  const proof = user?.accountDeletion;
  if (
    !proof?.verifiedAt ||
    !proof.tokenHash ||
    new Date(proof.tokenExpiresAt).getTime() <= Date.now() ||
    !isProofTokenMatch(deletionToken, proof.tokenHash)
  ) {
    throw new ApiError(410, "Email verification expired. Request a new code.");
  }

  const liveStatuses = new Set(["active", "cancelling", "past_due"]);
  if (liveStatuses.has(user.planStatus) && user.billingSubscriptionId) {
    const client = await getDodoClient();
    if (!client) {
      throw new ApiError(503, "We could not cancel your subscription safely. Please try again later.");
    }
    try {
      await client.subscriptions.update(user.billingSubscriptionId, { cancel_at_next_billing_date: true });
    } catch (error) {
      console.error("Dodo account-deletion cancellation failed:", error?.status ?? error?.name);
      throw new ApiError(502, "We could not cancel your subscription safely. Please try again.");
    }
  }

  const deleted = await deleteUserAccount(req.user._id);
  if (!deleted) throw new ApiError(404, "User not found");

  return clearAuthCookies(res)
    .status(200)
    .json(new ApiResponse(200, null, "Account deleted permanently"));
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { resetToken, newPassword } = req.body ?? {};

  if (typeof resetToken !== "string" || !resetToken || typeof newPassword !== "string") {
    throw new ApiError(400, "Verification and new password are required");
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    throw new ApiError(400, `Password can be at most ${MAX_PASSWORD_LENGTH} characters`);
  }

  const user = await User.findById(req.user._id).select("+password +passwordReset");
  const proof = user?.passwordReset;

  // This is the actual gate: no accepted code for this user means no password change.
  if (
    !proof?.verifiedAt ||
    !proof.tokenHash ||
    new Date(proof.tokenExpiresAt).getTime() <= Date.now() ||
    !isProofTokenMatch(resetToken, proof.tokenHash)
  ) {
    // 410 tells the client to send the user back to the first step
    throw new ApiError(410, SESSION_EXPIRED);
  }

  if (user.password && (await user.isPasswordCorrect(newPassword))) {
    throw new ApiError(400, "Choose a password different from your current one");
  }

  user.password = newPassword; // hashed by the model's pre-save hook
  user.passwordChangedAt = new Date(); // signs out every other device
  user.passwordReset = undefined; // the proof is single-use
  await user.save({ validateBeforeSave: false });

  // new cookies for this device, so the person who just changed the password stays logged in
  return sendSession(res, user, 200, "Password updated");
});
