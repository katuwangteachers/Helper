// Consolidator s2: the imported template files are kept in the CURRENT school year's saved settings (the `pref` table), like Reports > Saved results.
// The server keeps up to 10,000 characters per setting and 200 settings per year, so:
//   `consolFiles`            the list of imported files [{ id, name, at, n (reports), chunks, skipped, ignored }], newest first
//   `consol_<id>_<k>`        the reports of one file, cut into chunks that each stay under the limit
import { getMeta, setMeta, remove } from '../db/db.js'
import { SETTINGS_KEY, cleanSettings } from './consolidateSettings.js'

const removeMeta = (key) => remove('meta', key)

export const FILES_KEY = 'consolFiles'
export const MAX_FILES = 30 // files in the list
export const MAX_KEYS = 120 // settings this tool may use (the year holds 200 in all)
export const CHUNK_CHARS = 9000

// the stored size of a value: it is saved as text inside JSON, so every quote counts double; measuring the plain JSON let a quote-heavy chunk go over the server's limit
const stored = (x) => JSON.stringify(JSON.stringify(x)).length
const keyOf = (id, k) => `consol_${id}_${k}`
export const newFileId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

// one report cut down until it fits a chunk alone: competency texts shorter, then dropped
export function fitReport(rep, cap = CHUNK_CHARS) {
  let r = rep
  for (const len of [150, 80, 0]) {
    r = { ...rep, lcs: (rep.lcs || []).map((c) => ({ ...c, t: String(c.t || '').slice(0, len) })) }
    if (stored(r) <= cap) return r
  }
  const small = { ...r, lcs: r.lcs.slice(0, 20) }
  return stored(small) <= cap ? small : { ...small, lad: undefined } // the ladder is the last thing cut
}

// reports -> chunks (arrays) whose JSON each stays under `cap`
export function chunkReports(reports, cap = CHUNK_CHARS) {
  const chunks = []
  let cur = [], size = 2
  for (const rep of reports.map((x) => fitReport(x, cap))) {
    const len = stored(rep) + 1
    if (cur.length && size + len > cap) { chunks.push(cur); cur = []; size = 2 }
    cur.push(rep); size += len
  }
  if (cur.length) chunks.push(cur)
  return chunks
}

export const keysUsed = (files) => (files || []).reduce((n, f) => n + 1 + (f.chunks || 0), 1)
const cleanFiles = (v) => (Array.isArray(v) ? v.filter((f) => f && typeof f.id === 'string' && /^[a-z0-9]{1,30}$/.test(f.id)) : [])

export async function listFiles() { return cleanFiles(await getMeta(FILES_KEY)) }

// Keep a file's reports. A file with the same name replaces the earlier one. Throws Error('FULL') when the year has no room left.
export async function saveFile({ name, reports, skipped = 0, ignored = 0, why = {}, now = new Date() }) {
  const before = await listFiles()
  const same = before.find((f) => f.name.toLowerCase() === String(name).toLowerCase())
  const rest = before.filter((f) => f !== same)
  const chunks = chunkReports(reports)
  const entry = { id: newFileId(), name: String(name).slice(0, 120), at: now.toISOString(), n: reports.length, chunks: chunks.length, skipped, ignored, ...(why.empty ? { empty: why.empty } : {}), ...(why.unclear ? { unclear: why.unclear } : {}) }
  const next = [entry, ...rest]
  if (next.length > MAX_FILES || keysUsed(next) > MAX_KEYS) throw new Error('FULL')
  for (let k = 0; k < chunks.length; k++) await setMeta(keyOf(entry.id, k), chunks[k])
  await setMeta(FILES_KEY, next)
  if (same) for (let k = 0; k < (same.chunks || 0); k++) await removeMeta(keyOf(same.id, k)).catch(() => {})
  return { entry, replaced: !!same, files: next }
}

export async function loadReports(file) {
  const out = []
  for (let k = 0; k < (file.chunks || 0); k++) { const v = await getMeta(keyOf(file.id, k)); if (Array.isArray(v)) out.push(...v) }
  return out
}

export async function removeFile(id) {
  const before = await listFiles()
  const gone = before.find((f) => f.id === id)
  const next = before.filter((f) => f.id !== id)
  await setMeta(FILES_KEY, next)
  if (gone) for (let k = 0; k < (gone.chunks || 0); k++) await removeMeta(keyOf(gone.id, k)).catch(() => {})
  return next
}

// the report settings (grade range, subject order, component subjects): one setting of the school year
export async function loadSettings() { try { return cleanSettings(await getMeta(SETTINGS_KEY)) } catch { return cleanSettings(null) } }
export async function saveSettings(s) { const c = cleanSettings(s); await setMeta(SETTINGS_KEY, c); return c }
