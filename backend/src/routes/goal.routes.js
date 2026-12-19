import { Router } from "express";
import { createGoal, deleteGoal, getGoals, updateGoal } from "../controllers/goal.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import { rateLimit } from "../middlewares/rateLimit.middleware.js";

// mounted at /api/v1/goals (every route needs a session; every query is scoped to req.user._id)
//
// GET    /            the user's goals (definitions only; progress is computed on the client)
// POST   /            { type, target, period?, title?, journalId? }  403 PLAN_LIMIT / maxActiveGoals when the plan is full
//                     own goal: { type: "custom", title, dueDate?, repeat?: none|daily|weekly|monthly, target?: ticks per repeat }
// PATCH  /:goalId     { target?, period?, title?, status? }
//                     own goals also: { dueDate?, repeat?, complete: true|false, on: "YYYY-MM-DD" } (tick / undo a tick for that day)
// DELETE /:goalId
const router = Router();

// goal writes are tiny and rare; this only stops a runaway client or script (per signed-in user, falling back to IP)
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: "Too many goal changes, please wait a minute and try again",
  keyBy: (req) => (req.user?._id ? String(req.user._id) : null),
});

router.get("/", verifyJWT, getGoals);
router.post("/", verifyJWT, writeLimiter, createGoal);
router.patch("/:goalId", verifyJWT, writeLimiter, updateGoal);
router.delete("/:goalId", verifyJWT, writeLimiter, deleteGoal);

export { router as goalRouter };
