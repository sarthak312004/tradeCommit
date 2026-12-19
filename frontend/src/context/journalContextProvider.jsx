import { useEffect, useRef, useState } from "react"
import { journalContext } from "./Context"

import { DEFAULT_CURRENCY } from "../utils/currencies"
import { readJson } from "../utils/http"
import { fetchPrefetched } from "../utils/prefetch"
import { MAX_IMPORT_BATCH_SIZE } from "../services/importApi"
import { refreshProfile } from "../services/profileApi"

const API_BASE = "/api/v1/journals"
const TEMP_PREFIX = "pending-"
const isPending = (id) => String(id).startsWith(TEMP_PREFIX)

const extractImagesFromAnalysis = (analysis) => {
    if (typeof analysis !== "string") return []

    const matches = [...analysis.matchAll(/<img[^>]+src=["']([^"']+)["'][^>]*>/gi)]
    const urls = matches.map((match) => match[1]).filter(Boolean)
    return [...new Set(urls)]
}

const normalizeTradeForBackend = (trade) => {
    const rawDirection = String((trade.direction ?? trade.side ?? "Long")).trim()
    const normalizedDirection = rawDirection.toLowerCase() === "short" ? "short" : "long"
    const assetName = String(trade.assetName ?? trade.symbol ?? "").trim()
    const quantity = Number(trade.quantity ?? trade.qty ?? 0)
    const entryPrice = Number(trade.entryPrice ?? trade.entry ?? 0)
    const exitPriceValue = trade.exitPrice ?? trade.exit ?? ""
    const exitPrice = exitPriceValue === "" || exitPriceValue === null || exitPriceValue === undefined ? "" : Number(exitPriceValue)
    const stopLoss = trade.stopLoss === "" || trade.stopLoss === null || trade.stopLoss === undefined ? "" : Number(trade.stopLoss)

    return {
        assetName,
        symbol: assetName,
        date: trade.date ?? new Date().toISOString().slice(0, 10),
        quantity,
        qty: quantity,
        direction: normalizedDirection,
        side: normalizedDirection,
        ...(trade.confidence !== undefined ? { confidence: trade.confidence } : {}),
        entryPrice,
        entry: entryPrice,
        exitPrice,
        exit: exitPrice,
        stopLoss,
        analysis: trade.analysis ?? "",
        images: [...new Set([
            ...(Array.isArray(trade.images) ? trade.images : []),
            ...extractImagesFromAnalysis(trade.analysis ?? ""),
        ])],
        customFields: Array.isArray(trade.customFields) ? trade.customFields : [],
        removedImages: Array.isArray(trade.removedImages) ? trade.removedImages : [],
        isDraft: trade.isDraft === true,
        ...(trade.clientMutationId ? { clientMutationId: trade.clientMutationId } : {}),
    }
}

const normalizeContext = (context) => ({
    strategy: context?.strategy ?? "",
    attributes: Array.isArray(context?.attributes)
        ? context.attributes.map(({ key, label, type, value, options }) => ({ key, label, type, value, ...(options ? { options } : {}) }))
        : [],
})

const normalizeGuardrails = (guardrails) => guardrails ? ({
    stopLossRequired: guardrails.stopLossRequired === true,
    maxDailyLoss: guardrails.maxDailyLoss ?? null,
    maxTradesPerDay: guardrails.maxTradesPerDay ?? null,
    maxRiskPerTrade: guardrails.maxRiskPerTrade ?? null,
    updatedAt: guardrails.updatedAt ?? null,
}) : null

const normalizeAutoLog = (autoLog) => ({
    enabled: Boolean(autoLog?.enabled),
    brokerId: autoLog?.brokerId || "custom",
    totalLoggedCount: Number(autoLog?.totalLoggedCount ?? 0),
    lastReceivedAt: autoLog?.lastReceivedAt ?? null,
    lastStatus: autoLog?.lastStatus || "idle",
    lastMessage: autoLog?.lastMessage || "",
})

const normalizeTradeForFrontend = (trade) => {
    const rawQuantity = trade.quantity ?? trade.qty ?? 0
    const quantity = trade.isDraft && Number(rawQuantity) === 0 ? "" : Number(rawQuantity)
    const rawEntry = trade.entry ?? trade.entryPrice ?? ""
    const entry = trade.isDraft && Number(rawEntry) === 0 ? "" : rawEntry
    return {
        id: trade.id ?? trade._id,
        symbol: trade.symbol ?? trade.assetName ?? "",
        assetName: trade.assetName ?? trade.symbol ?? "",
        date: trade.date ?? "",
        quantity,
        qty: quantity,
        direction: trade.direction ?? trade.side ?? "Long",
        side: trade.side ?? trade.direction ?? "Long",
        confidence: trade.confidence == null ? null : Number(trade.confidence),
        entry,
        entryPrice: entry,
        exit: trade.exit ?? trade.exitPrice ?? "",
        exitPrice: trade.exitPrice ?? trade.exit ?? "",
        stopLoss: trade.stopLoss ?? "",
        analysis: trade.analysis ?? "",
        images: Array.isArray(trade.images) ? trade.images : [],
        customFields: Array.isArray(trade.customFields) ? trade.customFields : [],
        isDraft: trade.isDraft === true,
        ...(trade.clientMutationId ? { clientMutationId: trade.clientMutationId } : {}),
        status: trade.isDraft ? "Draft" : trade.status ?? ((trade.exit == null || trade.exit === "") ? "Open" : "Closed"),
        pnl: trade.isDraft ? null : trade.pnl ?? "$0",
        createdAt: trade.createdAt ?? new Date().toISOString(),
        updatedAt: trade.updatedAt ?? new Date().toISOString(),
    }
}

const saveErrorText = (error, fallback) =>
    error instanceof TypeError ? "Can't reach the server. Check your connection and retry." : error?.message || fallback

const normalizeJournalForFrontend = (journal) => ({
    id: journal.id ?? journal._id,
    _id: journal._id,
    name: journal.name ?? journal.journalName ?? "Untitled journal",
    journalName: journal.journalName ?? journal.name ?? "Untitled journal",
    description: journal.description ?? "",
    mode: journal.mode === "backtest" ? "backtest" : "live",
    currency: journal.currency ?? DEFAULT_CURRENCY,
    startingBalance: Number(journal.startingBalance) > 0 ? Number(journal.startingBalance) : null,
    context: normalizeContext(journal.context),
    guardrails: normalizeGuardrails(journal.guardrails),
    autoLog: normalizeAutoLog(journal.autoLog),
    readOnly: journal.readOnly === true,
    createdAt: journal.createdAt ?? new Date().toISOString(),
    updatedAt: journal.updatedAt ?? new Date().toISOString(),
    updated: "Just now",
    trades: (journal.trades ?? []).map(normalizeTradeForFrontend),
})

function JournalContextProvider({children}){
    const [journals, setJournals] = useState([])
    const [selectedJournalId, setSelectedJournalId] = useState(null)
    const journalsRef = useRef(journals)
    // true until the first journals request has answered, so empty states don't flash for returning users
    const [isLoading, setIsLoading] = useState(true)
    // retry / discard handlers of trades whose save is running or failed, by trade id
    const tradeSyncRef = useRef(new Map())
    const tradeMutationRef = useRef(new Map())

    useEffect(() => {
        journalsRef.current = journals
    }, [journals])

    useEffect(() => {
        let latestLoad = 0

        const loadJournals = async () => {
            const loadId = ++latestLoad
            setIsLoading(true)
            try {
                // No separate auth pre-flight: the journals request itself answers 401 when logged out.
                // On first load this reuses the request index.html started before the bundle arrived.
                const response = await fetchPrefetched("journals", API_BASE)
                if (response.status === 401) {
                    if (loadId === latestLoad) {
                        setJournals([])
                        setSelectedJournalId(null)
                    }
                    return
                }

                const rows = await readJson(response)
                const nextJournals = (rows ?? []).map(normalizeJournalForFrontend)
                if (loadId !== latestLoad) return
                setJournals(nextJournals)
                setSelectedJournalId((currentId) => currentId ?? nextJournals[0]?.id ?? null)
            } catch {
                if (loadId === latestLoad) {
                    setJournals([])
                    setSelectedJournalId(null)
                }
            } finally {
                if (loadId === latestLoad) setIsLoading(false)
            }
        }

        window.addEventListener("auth-state-changed", loadJournals)
        window.addEventListener("plan-state-changed", loadJournals)
        loadJournals()

        return () => {
            latestLoad += 1
            window.removeEventListener("auth-state-changed", loadJournals)
            window.removeEventListener("plan-state-changed", loadJournals)
        }
    }, [])

    useEffect(() => {
        let active = true
        let isRefreshing = false
        let controller

        const refreshAutoLoggedTrades = async () => {
            if (!active || isRefreshing || document.visibilityState === "hidden") return
            const activeJournals = journalsRef.current.filter(
                (journal) => journal.autoLog?.enabled && !isPending(journal.id)
            )
            if (activeJournals.length === 0) return

            isRefreshing = true
            controller = new AbortController()
            try {
                await Promise.all(activeJournals.map(async (journal) => {
                    try {
                        const rows = await readJson(await fetch(`${API_BASE}/${journal.id}/trades`, {
                            credentials: "include",
                            signal: controller.signal,
                        }))
                        if (!active) return

                        const saved = (rows ?? []).map(normalizeTradeForFrontend)
                        setJournals((current) => current.map((item) => {
                            if (item.id !== journal.id) return item
                            const pending = item.trades.filter((trade) => trade.syncState)
                            const currentSaved = item.trades.filter((trade) => !trade.syncState)
                            const unchanged = currentSaved.length === saved.length &&
                                currentSaved.every((trade, index) =>
                                    trade.id === saved[index]?.id &&
                                    trade.updatedAt === saved[index]?.updatedAt
                                )
                            return unchanged
                                ? item
                                : { ...item, trades: [...pending, ...saved], updated: "Just now" }
                        }))
                    } catch (error) {
                        if (active && error.name !== "AbortError") {
                            console.error("Could not refresh auto-logged trades:", error)
                        }
                    }
                }))
            } finally {
                isRefreshing = false
            }
        }

        const timer = window.setInterval(refreshAutoLoggedTrades, 10_000)
        document.addEventListener("visibilitychange", refreshAutoLoggedTrades)
        window.addEventListener("focus", refreshAutoLoggedTrades)

        return () => {
            active = false
            window.clearInterval(timer)
            document.removeEventListener("visibilitychange", refreshAutoLoggedTrades)
            window.removeEventListener("focus", refreshAutoLoggedTrades)
            controller?.abort()
        }
    }, [])

    const hasUnsavedTrades = journals.some((journal) => journal.trades.some((trade) => trade.syncState))
    useEffect(() => {
        if (!hasUnsavedTrades) return undefined
        const warn = (event) => event.preventDefault()
        window.addEventListener("beforeunload", warn)
        return () => window.removeEventListener("beforeunload", warn)
    }, [hasUnsavedTrades])

    // Show and select the journal immediately; the real id is swapped in when the server answers.
    const createJournal = async (name, currency = DEFAULT_CURRENCY) => {
        const trimmed = name.trim()
        const tempId = `${TEMP_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const previousSelectedId = selectedJournalId
        const placeholder = {
            ...normalizeJournalForFrontend({ id: tempId, _id: tempId, name: trimmed, currency, trades: [] }),
            syncState: "saving",
        }

        setJournals((current) => [...current, placeholder])
        setSelectedJournalId(tempId)

        try {
            const response = await fetch(API_BASE, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: trimmed, currency })
            })

            const created = { ...normalizeJournalForFrontend(await readJson(response)), createdInSession: true }
            setJournals((current) => current.map((journal) => journal.id === tempId ? created : journal))
            setSelectedJournalId((currentId) => currentId === tempId ? created.id : currentId)
            refreshProfile()
            return created
        } catch (error) {
            setJournals((current) => current.filter((journal) => journal.id !== tempId))
            setSelectedJournalId((currentId) => currentId === tempId ? previousSelectedId : currentId)
            throw error
        }
    }

    const updateJournalMode = async (id, mode) => {
        if (isPending(id)) throw new Error("This journal is still being created. Try again in a moment.")
        if (!["live", "backtest"].includes(mode)) throw new Error("Journal mode must be live or backtest")
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "PATCH", credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode })
        })
        const updated = normalizeJournalForFrontend(await readJson(response))
        setJournals((current) => current.map((journal) => journal.id === id ? { ...journal, mode: updated.mode } : journal))
        return updated.mode
    }

    // Optional account size used to show returns as a percentage on Home (null clears it). Only this one field of
    // the journal changes in memory, so trades that are still being saved are left exactly as they are.
    const updateJournalStartingBalance = async (id, startingBalance) => {
        if (isPending(id)) throw new Error("This journal is still being created. Try again in a moment.")
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "PATCH", credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ startingBalance })
        })
        const saved = normalizeJournalForFrontend(await readJson(response))
        setJournals((current) => current.map((journal) => journal.id === id ? { ...journal, startingBalance: saved.startingBalance } : journal))
        return saved.startingBalance
    }

    const updateJournal = async (id, name) => {
        if (isPending(id)) return // still being saved; there is nothing on the server to rename yet
        const trimmed = name.trim()
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: trimmed })
        })

        const updated = normalizeJournalForFrontend(await readJson(response))
        setJournals((current) => current.map((journal) => journal.id === id ? updated : journal))
        return updated
    }

    // Saves the journal's strategy description and default trade properties (see JournalContextDialog).
    const updateJournalContext = async (id, context, { applyToExisting = true, mode } = {}) => {
        if (isPending(id)) throw new Error("This journal is still being created. Try again in a moment.")
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ context, applyToExistingTrades: applyToExisting, ...(mode ? { mode } : {}) })
        })

        const saved = normalizeJournalForFrontend(await readJson(response))
        // When asked to, the server also applies the context to trades logged earlier, so take their refreshed
        // properties. Everything else on a trade stays as it is in memory (including trades still being saved).
        const savedFields = new Map(applyToExisting ? (saved.trades ?? []).map((trade) => [String(trade.id), trade.customFields]) : [])
        setJournals((current) => current.map((journal) => journal.id === id ? {
            ...journal,
            context: saved.context,
            mode: saved.mode,
            trades: journal.trades.map((trade) => savedFields.has(String(trade.id)) ? { ...trade, customFields: savedFields.get(String(trade.id)) } : trade)
        } : journal))
        refreshProfile()
        return saved.context
    }

    const updateJournalAutoLogState = (journalId, autoLogPatch) => {
        setJournals((current) => current.map((journal) => (
            journal.id === journalId
                ? { ...journal, autoLog: normalizeAutoLog({ ...journal.autoLog, ...autoLogPatch }) }
                : journal
        )))
    }

    const updateJournalGuardrails = async (id, guardrails) => {
        if (isPending(id)) throw new Error("This journal is still being created. Try again in a moment.")
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ guardrails })
        })
        const saved = normalizeJournalForFrontend(await readJson(response))
        setJournals((current) => current.map((journal) => journal.id === id ? { ...journal, guardrails: saved.guardrails } : journal))
        return saved.guardrails
    }

    const deleteJournal = async (id) => {
        if (isPending(id)) throw new Error("This journal is still being created. Try again in a moment.")
        const response = await fetch(`${API_BASE}/${id}`, {
            method: "DELETE",
            credentials: "include",
        })
        await readJson(response)

        setJournals((current) => {
            const remaining = current.filter((journal) => journal.id !== id)
            setSelectedJournalId((currentId) => currentId === id ? remaining[0]?.id ?? null : currentId)
            return remaining
        })
        refreshProfile()
    }

    const selectJournal = (id) => {
        setSelectedJournalId(id)
    }

    const uploadTradeImage = async (journalId, file) => {
        const formData = new FormData()
        formData.append("image", file)

        const response = await fetch(`${API_BASE}/${journalId}/trades/images`, {
            method: "POST",
            credentials: "include",
            body: formData,
        })

        const uploadedImage = await readJson(response)
        return uploadedImage.url
    }

    const patchTrade = (journalId, tradeId, change) => {
        setJournals((current) => current.map((journal) => (
            journal.id !== journalId ? journal : {
                ...journal,
                updated: "Just now",
                trades: journal.trades.map((trade) => trade.id !== tradeId ? trade : (typeof change === "function" ? change(trade) : { ...trade, ...change })),
            }
        )))
    }

    // Optimistic: the card appears at the top the moment the form closes, marked "Saving...". `prepare` (from the
    // form) finishes any screenshot uploads in the background, then the trade is sent. When the server answers,
    // the card is swapped for the saved trade in place. If anything fails the card stays, marked with Retry / Discard.
    // `onSaved(created)` is optional and runs only once the server has confirmed the trade (also after a Retry),
    // never for the optimistic card.
    const addTrade = (journalId, trade, options = {}) => {
        const mutationId = options.clientMutationId ?? trade.clientMutationId
        const existingTempId = mutationId ? tradeMutationRef.current.get(mutationId) : null
        const existingSync = existingTempId ? tradeSyncRef.current.get(existingTempId) : null
        if (existingSync?.updateAndRetry) return existingSync.updateAndRetry(trade, options)

        const tempId = `${TEMP_PREFIX}trade-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const latestRef = { trade, options }
        const placeholder = {
            ...normalizeTradeForFrontend({ ...trade, id: tempId, createdAt: new Date().toISOString() }),
            syncState: "saving",
            syncError: "",
        }
        setJournals((current) => current.map((journal) => (
            journal.id === journalId ? { ...journal, trades: [placeholder, ...journal.trades], updated: "Just now" } : journal
        )))

        const save = async (nextTrade = latestRef.trade, nextOptions = latestRef.options) => {
            latestRef.trade = nextTrade
            latestRef.options = nextOptions
            patchTrade(journalId, tempId, {
                ...normalizeTradeForFrontend({ ...nextTrade, id: tempId }),
                syncState: "saving",
                syncError: ""
            })
            try {
                const ready = nextOptions.prepare ? await nextOptions.prepare() : nextTrade
                const response = await fetch(`${API_BASE}/${journalId}/trades`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(normalizeTradeForBackend(ready))
                })
                const created = normalizeTradeForFrontend(await readJson(response))
                tradeSyncRef.current.delete(tempId)
                if (mutationId) tradeMutationRef.current.delete(mutationId)
                patchTrade(journalId, tempId, () => created)
                refreshProfile()
                try {
                    latestRef.options.onSaved?.(created)
                } catch (callbackError) {
                    console.error('Trade saved, but the saved-callback failed:', callbackError)
                }
                return created
            } catch (error) {
                patchTrade(journalId, tempId, { syncState: "failed", syncError: saveErrorText(error, "Could not save this trade.") })
                return null
            }
        }

        tradeSyncRef.current.set(tempId, {
            retry: save,
            updateAndRetry: (nextTrade, nextOptions) => save(nextTrade, nextOptions),
            discard: () => {
                if (mutationId) tradeMutationRef.current.delete(mutationId)
                setJournals((current) => current.map((journal) => (
                    journal.id === journalId ? { ...journal, trades: journal.trades.filter((item) => item.id !== tempId) } : journal
                )))
            },
        })
        if (mutationId) tradeMutationRef.current.set(mutationId, tempId)
        return save()
    }

    // Same idea for edits: the card shows the new values straight away; if saving fails it offers Retry,
    // or "Undo changes" to go back to the version that was last saved.
    const updateTrade = (journalId, tradeId, updatedTrade, { prepare } = {}) => {
        const previous = journals.find((journal) => journal.id === journalId)?.trades.find((trade) => trade.id === tradeId)
        patchTrade(journalId, tradeId, {
            ...normalizeTradeForFrontend({ ...updatedTrade, id: tradeId, createdAt: previous?.createdAt }),
            syncState: "saving",
            syncError: "",
        })

        const save = async () => {
            patchTrade(journalId, tradeId, { syncState: "saving", syncError: "" })
            try {
                const ready = prepare ? await prepare() : updatedTrade
                const response = await fetch(`${API_BASE}/${journalId}/trades/${tradeId}`, {
                    method: "PATCH",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(normalizeTradeForBackend(ready))
                })
                const saved = normalizeTradeForFrontend(await readJson(response))
                tradeSyncRef.current.delete(tradeId)
                patchTrade(journalId, tradeId, () => saved)
                return saved
            } catch (error) {
                patchTrade(journalId, tradeId, { syncState: "failed", syncError: saveErrorText(error, "Could not save your changes.") })
                return null
            }
        }

        tradeSyncRef.current.set(tradeId, {
            retry: save,
            discard: () => previous && patchTrade(journalId, tradeId, () => previous),
        })
        return save()
    }

    const retryTradeSave = (tradeId) => tradeSyncRef.current.get(tradeId)?.retry()

    const discardTradeSave = (tradeId) => {
        tradeSyncRef.current.get(tradeId)?.discard()
        tradeSyncRef.current.delete(tradeId)
    }

    const deleteTrade = async (journalId, tradeId) => {
        if (isPending(tradeId)) return discardTradeSave(tradeId) // never reached the server, so just drop the card
        const response = await fetch(`${API_BASE}/${journalId}/trades/${tradeId}`, {
            method: "DELETE",
            credentials: "include",
        })
        await readJson(response)

        setJournals((current) => current.map((journal) => (
            journal.id === journalId
                ? { ...journal, trades: journal.trades.filter((trade) => trade.id !== tradeId), updated: "Just now" }
                : journal
        )))
        refreshProfile()
    }

    // Saves the trades a person reviewed in the import dialog: `groups` is [{ journalId, trades }], one entry per
    // journal. The server validates and skips trades that already exist, then the affected journals are re-read so
    // the new trades show up with their saved ids and properties. Trades still being saved in the form are kept.
    const importTrades = async (groups) => {
        if (groups.some((group) => isPending(group.journalId))) throw new Error("A journal is still being created. Try again in a moment.")
        const entries = groups.flatMap(({ journalId, trades }) => trades.map((trade) => ({ journalId, trade })))
        if (entries.length === 0) throw new Error("Select at least one trade to import")

        const totals = new Map()
        let processed = 0
        const refreshImportedJournals = async () => {
            const journalIds = [...totals]
                .filter(([, result]) => result.imported > 0)
                .map(([journalId]) => journalId)
            await Promise.all(journalIds.map(async (journalId) => {
                try {
                    const rows = await readJson(await fetch(`${API_BASE}/${journalId}/trades`, { credentials: "include" }))
                    const saved = (rows ?? []).map(normalizeTradeForFrontend)
                    setJournals((current) => current.map((journal) => journal.id === journalId
                        ? { ...journal, trades: [...journal.trades.filter((trade) => trade.syncState), ...saved], updated: "Just now" }
                        : journal))
                } catch {
                    // The trades are saved; they appear on the next reload if this refresh failed.
                }
            }))
        }

        try {
            for (let start = 0; start < entries.length; start += MAX_IMPORT_BATCH_SIZE) {
                const batchGroups = new Map()
                for (const { journalId, trade } of entries.slice(start, start + MAX_IMPORT_BATCH_SIZE)) {
                    const batch = batchGroups.get(journalId) ?? []
                    batch.push(trade)
                    batchGroups.set(journalId, batch)
                }
                const batch = [...batchGroups].map(([journalId, trades]) => ({ journalId, trades }))
                const response = await fetch("/api/v1/imports/commit", {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ groups: batch })
                })
                const result = await readJson(response)
                processed += batch.reduce((sum, group) => sum + group.trades.length, 0)
                for (const item of result?.journals ?? []) {
                    const total = totals.get(item.journalId) ?? { journalId: item.journalId, imported: 0, duplicates: 0 }
                    total.imported += item.imported
                    total.duplicates += item.duplicates
                    totals.set(item.journalId, total)
                }
            }
        } catch (error) {
            if (processed > 0) {
                await refreshImportedJournals()
                throw new Error(`Part of the file was imported before an error: ${error.message} You can retry; already imported trades will be skipped.`, { cause: error })
            }
            throw error
        }

        await refreshImportedJournals()
        const journals = [...totals.values()]
        return {
            imported: journals.reduce((sum, item) => sum + item.imported, 0),
            duplicates: journals.reduce((sum, item) => sum + item.duplicates, 0),
            journals,
        }
    }

    const selectedJournal = journals.find((journal) => journal.id === selectedJournalId) ?? null

    return (
        <journalContext.Provider value={{
            journals,
            isLoading,
            selectedJournal,
            createJournal,
            updateJournal,
            updateJournalMode,
            updateJournalStartingBalance,
            updateJournalContext,
            updateJournalGuardrails,
            updateJournalAutoLogState,
            deleteJournal,
            selectJournal,
            uploadTradeImage,
            addTrade,
            updateTrade,
            retryTradeSave,
            discardTradeSave,
            deleteTrade,
            importTrades,
        }}>
            {children}
        </journalContext.Provider>
    )
}
export {JournalContextProvider}
