import { Router } from "express";
import {
  getProfile,
  updateProfile,
  completeOnboarding,
  updateOnboardingGuide,
  updatePlannerWalkthrough,
  updateDemoFlywheel,
  setHeaderBackdrop,
  setFocusPreferences,
  uploadHeaderBackdropImage,
  resetPassword,
  sendPasswordResetOtp,
  verifyPasswordResetOtp,
  sendAccountDeletionOtp,
  verifyAccountDeletionOtp,
  deleteAccount,
} from "../controllers/profile.controller.js";
import {
  resetForgottenPassword,
  sendForgotPasswordOtp,
  verifyForgotPasswordOtp,
} from "../controllers/forgotPassword.controller.js";
import { sendLoginOtp, verifyLoginOtp } from "../controllers/loginOtp.controller.js";
import { sendSignupOtp, verifySignupOtp } from "../controllers/signupOtp.controller.js";
import {
  checkAuthStatus,
  getAuthConfig,
  googleLogin,
  loginUser,
  logoutUser,
} from "../controllers/user.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import { upload } from "../middlewares/multer.middleware.js";
import { requireTrustedOrigin } from "../middlewares/csrf.middleware.js";
import { rateLimit } from "../middlewares/rateLimit.middleware.js";

const router = Router()
const accountByUser = (req) => (req.user?._id ? `account:${req.user._id}` : null)
const accountOtpLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, refundFailed: true, keyBy: accountByUser, message: "Too many account-deletion code requests. Try again later." })
const accountVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, refundFailed: true, keyBy: accountByUser, message: "Too many verification attempts. Try again later." })
const accountDeleteLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, refundFailed: true, keyBy: accountByUser, message: "Too many account-deletion attempts. Try again later." })

router.get("/config", getAuthConfig)
router.get("/check", verifyJWT, checkAuthStatus)
router.post("/login", loginUser)
// log in with an emailed code instead of a password
router.post("/login/send-otp", sendLoginOtp)
router.post("/login/verify-otp", verifyLoginOtp)
router.post("/signup/send-otp", sendSignupOtp)
router.post("/signup/verify-otp", verifySignupOtp)
// Google is both log in and sign up (creates the account on first use)
router.post("/google", googleLogin)
router.post("/logout", verifyJWT, logoutUser)

// forgot password (not logged in): email code -> proof token -> new password
router.post("/forgot-password/send-otp", sendForgotPasswordOtp)
router.post("/forgot-password/verify-otp", verifyForgotPasswordOtp)
router.post("/forgot-password/reset", resetForgottenPassword)

// profile + password change (logged-in users only). GET /profile also returns plan, planState and entitlements.
router.get("/profile", verifyJWT, getProfile)
// add / edit the display name and username (sign-up no longer asks for them)
router.patch("/profile", verifyJWT, updateProfile)
router.post("/onboarding/complete", verifyJWT, completeOnboarding)
router.patch("/onboarding/guide", verifyJWT, updateOnboardingGuide)
router.patch("/onboarding/planner-walkthrough", verifyJWT, updatePlannerWalkthrough)
router.patch("/onboarding/demo-flywheel", verifyJWT, updateDemoFlywheel)
// header background: a built-in scene / none (JSON), or the user's own picture (multipart)
router.put("/header-backdrop", verifyJWT, setHeaderBackdrop)
router.put("/focus-preferences", verifyJWT, setFocusPreferences)
router.post("/header-backdrop/image", verifyJWT, upload.single("image"), uploadHeaderBackdropImage)
router.post("/password/send-otp", verifyJWT, sendPasswordResetOtp)
router.post("/password/verify-otp", verifyJWT, verifyPasswordResetOtp)
router.post("/password/reset", verifyJWT, resetPassword)
router.post("/account/send-otp", requireTrustedOrigin, verifyJWT, accountOtpLimiter, sendAccountDeletionOtp)
router.post("/account/verify-otp", requireTrustedOrigin, verifyJWT, accountVerifyLimiter, verifyAccountDeletionOtp)
router.post("/account/delete", requireTrustedOrigin, verifyJWT, accountDeleteLimiter, deleteAccount)


export { router as userRouter }
