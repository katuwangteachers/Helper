// results S1c: a saved results package is also recorded in the database (the school year's saved settings), so Reports > Saved results lists it.
// One record per test: saving the same test again replaces its record. Small on purpose (the file itself is rebuilt from the saved scores on demand).
import { getMeta, setMeta } from '../db/db.js'

export const SAVED_KEY = 'resultsSaved'
export const SAVED_CAP = 20 // the database keeps up to 10,000 characters per saved setting

const cut = (s, n) => String(s ?? '').slice(0, n)
export function savedEntry({ test, label, file, pkg, pass, head, now = new Date() }) {
  const s = pkg.res.summary
  return { id: test.id, name: cut(label, 120), file: cut(file, 120), at: now.toISOString(), mps: s.n ? s.mps : null, scored: pkg.res.scored.length, of: pkg.res.rows.length, pass, head: cut(head, 60) }
}
// newest first, one per test, at most `cap`
export const upsertSaved = (list, entry, cap = SAVED_CAP) => [entry, ...(Array.isArray(list) ? list : []).filter((x) => x && x.id !== entry.id)].slice(0, cap)
export const removeSaved = (list, id) => (Array.isArray(list) ? list : []).filter((x) => x && x.id !== id)

export async function listSaved() { const v = await getMeta(SAVED_KEY); return Array.isArray(v) ? v : [] }
export async function saveRecord(entry) { const next = upsertSaved(await listSaved(), entry); await setMeta(SAVED_KEY, next); return next }
export async function deleteRecord(id) { const next = removeSaved(await listSaved(), id); await setMeta(SAVED_KEY, next); return next }
