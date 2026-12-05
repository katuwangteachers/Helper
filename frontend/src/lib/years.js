// School-year databases (plan "accounts", A8a): the calls to /api/years and /api/migrate/legacy, and the small rules the screens share.
// No React in here, so it is tested. The server decides; these helpers only tell the teacher before pressing a button.

export class YearError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message)
    this.name = 'YearError'
    this.status = status
    this.code = code
  }
}

async function call(path, method = 'GET', body) {
  let response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    })
  } catch {
    throw new YearError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  if (response.status === 401) globalThis.dispatchEvent?.(new Event('katuwang:signed-out'))
  let data = {}
  try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
  if (!response.ok) throw new YearError(data.error || response.statusText || 'Something went wrong.', { status: response.status, code: data.code || '' })
  return data
}

export const listYears = () => call('/api/years')
export const createYear = ({ label, carry = 'none', carryFrom }) =>
  call('/api/years', 'POST', carry === 'none' ? { label, carry } : { label, carry, carryFrom })
export const openYear = (id) => call(`/api/years/${Number(id)}/open`, 'POST', {})
export const archiveYear = (id) => call(`/api/years/${Number(id)}/archive`, 'POST', {})
export const reactivateYear = (id) => call(`/api/years/${Number(id)}/reactivate`, 'POST', {})
export const deleteYear = (id, confirm) => call(`/api/years/${Number(id)}`, 'DELETE', { confirm })
export const eraseAll = (password, confirm) => call('/api/erase', 'POST', { password, confirm }) // comply C4: all school data on this device
export const legacyPreview = () => call('/api/migrate/legacy')
export const legacyRun = () => call('/api/migrate/legacy', 'POST', {})

export const CARRY_MODES = ['none', 'classes', 'promote']
const LABEL_RE = /^(\d{4})-(\d{4})$/

// Same rule as backend/app/years.py label_problem: 2026-2027, the second year is the first plus one.
export function labelProblem(label) {
  const m = LABEL_RE.exec(typeof label === 'string' ? label.trim() : '')
  if (!m) return 'Write the school year like 2026-2027.'
  const start = Number(m[1])
  if (Number(m[2]) !== start + 1 || start < 2000 || start > 2100) return 'A school year runs from one year to the next, for example 2026-2027.'
  return null
}

// The label to suggest in "Create database": the school profile's year if it has no database yet, else the year after the newest one.
export function suggestLabel(years, profileYear = '') {
  const have = new Set((years || []).map((y) => y.label))
  if (profileYear && !labelProblem(profileYear) && !have.has(profileYear)) return profileYear
  const starts = (years || []).map((y) => Number(String(y.label).slice(0, 4))).filter(Number.isFinite)
  if (!starts.length) return profileYear && !labelProblem(profileYear) ? profileYear : ''
  const next = Math.max(...starts) + 1
  return `${next}-${next + 1}`
}

export const currentYear = (state) => (state?.years || []).find((y) => y.id === state.currentId) || null
export const yearByLabel = (state, label) => (state?.years || []).find((y) => y.label === label) || null

// Does the old single database hold anything to move? (the dry run reports counts per store)
export const legacyTotal = (report) => Object.values(report?.legacy || {}).reduce((a, n) => a + (Number(n) || 0), 0)
export const needsLegacyMove = (report) => report?.status === 'preview' && legacyTotal(report) > 0

export const LEGACY_LABELS = {
  classes: 'Classes', learners: 'Learners', tests: 'Tests', scores: 'Answer sheets checked', scans: 'Scans', ecr: 'Class records', desc: 'Descriptive records',
}
// Rows for the report table: only stores that held something.
export function legacyRows(report) {
  return Object.keys(LEGACY_LABELS)
    .filter((k) => Number(report?.legacy?.[k]) > 0)
    .map((k) => ({ key: k, label: LEGACY_LABELS[k], found: report.legacy[k], moved: report.imported?.[k] ?? 0, skipped: report.skipped?.[k] ?? 0 }))
}
