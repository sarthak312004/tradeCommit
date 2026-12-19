import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import mongoose from 'mongoose'
import { rateLimit } from './middlewares/rateLimit.middleware.js'
import { publicErrorFields } from './utils/ApiError.js'
import { handleDodoWebhook } from './controllers/billing.controller.js'
import { receiveJournalWebhook } from './controllers/autoLog.controller.js'

const app = express()

app.disable('x-powered-by')
if (process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1)
}

const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)

if (allowedOrigins.length > 0) {
    app.use(cors({
        origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
        credentials: true,
    }))
}

// Payment-provider webhook: needs the RAW body to verify the signature, so it is mounted before the JSON parser.
// It is authenticated by that signature (not a cookie) and deliberately has no per-IP limiter: Dodo retries from its own addresses.
app.post('/api/v1/billing/webhook', express.raw({ type: 'application/json', limit: '256kb' }), handleDodoWebhook)

// Import commits are sent in batches of up to 1000 trades, so they need more than the 16kb limit used by other routes.
const jsonDefault = express.json({limit:"16kb"})
const jsonImport = express.json({limit:"12mb"})
app.use((req, res, next) => (req.path.startsWith('/api/v1/imports') ? jsonImport : jsonDefault)(req, res, next))
app.use(express.urlencoded({extended: true, limit:"16kb"})) 
app.use(cookieParser())

app.get('/api/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1
    res.status(dbReady ? 200 : 503).json({
        status: dbReady ? 'ok' : 'degraded',
        db: dbReady,
    })
})

import { userRouter } from './routes/user.routes.js'
import { journalRouter } from './routes/journal.routes.js'
import { tradeRouter } from './routes/trade.routes.js'
import { plannerRouter } from './routes/planner.routes.js'
import { feedbackRouter } from './routes/feedback.routes.js'
import { aiReviewRouter } from './routes/aiReview.routes.js'
import { aiRangeReviewRouter } from './routes/aiRangeReview.routes.js'
import { marketRouter } from './routes/market.routes.js'
import { progressRouter } from './routes/progress.routes.js'
import { importRouter } from './routes/import.routes.js'
import { billingRouter } from './routes/billing.routes.js'
import { goalRouter } from './routes/goal.routes.js'

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 })
app.use("/api/v1/auth/login", authLimiter)
app.use("/api/v1/auth/register", authLimiter)
app.use("/api/v1/auth/google", authLimiter)

// Signup code endpoints: per-email limits also apply; this caps raw volume per IP.
const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 })
app.use("/api/v1/auth/signup", otpLimiter)

// Password change codes: per-user cooldown/attempt limits also apply; this caps raw volume per IP.
const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 })
app.use("/api/v1/auth/password", passwordLimiter)
app.use("/api/v1/auth/forgot-password", passwordLimiter)

// Feedback and bug reports: a few submissions an hour per IP is plenty (status checks are not counted).
const feedbackLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 })
app.use("/api/v1/feedback", (req, res, next) => (req.method === "POST" ? feedbackLimiter(req, res, next) : next()))

// AI mentor reviews call Gemini's free tier, which has tight per-minute and per-day quotas: keep raw volume low per IP.
const aiReviewLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, refundFailed: true, message: "The AI mentor is receiving a lot of requests right now. Please try again in a few minutes." })
app.use("/api/v1/journals/:journalId/ai-review", (req, res, next) => (req.method === "POST" ? aiReviewLimiter(req, res, next) : next()))
app.use("/api/v1/journals/:journalId/ai-range-reviews", (req, res, next) => (req.method === "POST" ? aiReviewLimiter(req, res, next) : next()))

// Checkout creation calls the payment provider: a handful per IP is plenty (failed attempts are given back).
const checkoutLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, refundFailed: true })
app.use("/api/v1/billing/checkout", (req, res, next) => (req.method === "POST" ? checkoutLimiter(req, res, next) : next()))

// Live price + symbol search for the trade form: it polls while open, so allow a generous (but bounded) rate per IP.
const marketLimiter = rateLimit({ windowMs: 60 * 1000, max: 240, message: "Too many price requests, please slow down" })
app.use("/api/v1/market", marketLimiter)

app.use("/api/v1/auth", userRouter)
app.use("/api/v1/journals", journalRouter)
app.use("/api/v1/journals/:journalId/trades", tradeRouter)
app.use("/api/v1/journals/:journalId/ai-review", aiReviewRouter)
app.use("/api/v1/journals/:journalId/ai-range-reviews", aiRangeReviewRouter)
app.use("/api/v1/planners", plannerRouter)
app.use("/api/v1/feedback", feedbackRouter)
app.use("/api/v1/market", marketRouter)
app.use("/api/v1/progress", progressRouter)
app.use("/api/v1/imports", importRouter)
app.use("/api/v1/billing", billingRouter)
app.use("/api/v1/goals", goalRouter)

// The journal webhook is authenticated by its high-entropy per-journal URL token, not a session cookie.
const tradeWebhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, message: "Too many webhook deliveries, please slow down" })
app.post("/api/v1/webhooks/journal/:webhookToken", tradeWebhookLimiter, receiveJournalWebhook)

app.use("/api", (req, res) => {
    res.status(404).json({ statusCode: 404, success: false, message: "Route not found", errors: [] })
})

const here = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.resolve(here, '../../frontend/dist')
if (fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y' }))
    app.use(express.static(distDir, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
            if (filePath.endsWith(`${path.sep}sw.js`)) {
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
            } else if (filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
                res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
                res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
            }
        }
    }))
    app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        res.setHeader('Cache-Control', 'no-cache')
        res.sendFile(path.join(distDir, 'index.html'))
    })
}

app.use((error, req, res, next) => {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500
    if (Number.isFinite(error.retryAfterMs) && error.retryAfterMs > 0) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.retryAfterMs / 1000))))
    }
    if (statusCode >= 500) console.error(error)

    // Errors we throw on purpose (ApiError, e.g. "Email service is not configured") are safe to show.
    // Only unexpected crashes get the generic message in production.
    const isIntentional = error.success === false && typeof error.message === 'string'
    const hideMessage = statusCode >= 500 && process.env.NODE_ENV === 'production' && !isIntentional

    return res.status(statusCode).json({
        statusCode,
        success: false,
        message: hideMessage ? "Internal server error" : (error.message || "Internal server error"),
        errors: error.errors ?? [],
        ...publicErrorFields(error),
    })
})

export {app}
