import { readJson, requestJson } from '../utils/http'

const entriesCache = new Map()
const entriesRequests = new Map()

const baseUrl = (journalId) => `/api/v1/journals/${journalId}/plans`

const normalizeEntry = (entry) => ({
  id: entry.id ?? entry._id,
  journalId: entry.journalId,
  date: entry.date ?? '',
  scope: entry.scope ?? 'day',
  title: entry.title ?? '',
  content: entry.content ?? '',
  images: Array.isArray(entry.images) ? entry.images : [],
  createdAt: entry.createdAt,
  updatedAt: entry.updatedAt
})

const updateCachedEntries = (journalId, update) => {
  const current = entriesCache.get(journalId)
  if (current) entriesCache.set(journalId, update(current))
}

export const journalPlanApi = {
  async list(journalId) {
    if (entriesCache.has(journalId)) return entriesCache.get(journalId)
    if (entriesRequests.has(journalId)) return entriesRequests.get(journalId)

    const request = requestJson(baseUrl(journalId))
      .then((rows) => {
        const entries = (rows ?? []).map(normalizeEntry)
        entriesCache.set(journalId, entries)
        return entries
      })
      .finally(() => entriesRequests.delete(journalId))
    entriesRequests.set(journalId, request)
    return request
  },

  async create(journalId, entry) {
    const created = normalizeEntry(await requestJson(baseUrl(journalId), { method: 'POST', body: entry }))
    updateCachedEntries(journalId, (entries) => [...entries, created])
    return created
  },

  async update(journalId, entryId, entry) {
    const updated = normalizeEntry(await requestJson(`${baseUrl(journalId)}/${entryId}`, { method: 'PATCH', body: entry }))
    updateCachedEntries(journalId, (entries) => entries.map((item) => item.id === entryId ? updated : item))
    return updated
  },

  async remove(journalId, entryId) {
    await requestJson(`${baseUrl(journalId)}/${entryId}`, { method: 'DELETE' })
    updateCachedEntries(journalId, (entries) => entries.filter((item) => item.id !== entryId))
  },

  async uploadImage(journalId, file) {
    const formData = new FormData()
    formData.append('image', file)
    const response = await fetch(`${baseUrl(journalId)}/images`, {
      method: 'POST',
      credentials: 'include',
      body: formData
    })
    return (await readJson(response)).url
  }
}
