import { requestJson } from '../utils/http'

const API_BASE = '/api/v1/goals'

/** Goal definitions only: { id, type, target, period, title, status, journalId }. Progress is computed in utils/goals.js. */
export const goalApi = {
  list: () => requestJson(API_BASE, { cache: 'no-store' }).then((rows) => rows ?? []),
  create: (goal) => requestJson(API_BASE, { method: 'POST', body: goal }),
  update: (goalId, changes) => requestJson(`${API_BASE}/${goalId}`, { method: 'PATCH', body: changes }),
  remove: (goalId) => requestJson(`${API_BASE}/${goalId}`, { method: 'DELETE' })
}
