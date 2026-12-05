// sheets S2: correct one item of a SAVED checked sheet from the review pop-up. The saved answer is replaced (marked as fixed by the
// teacher, purple ring) and the score is worked out again with the same rules as a re-score (rescore.js).
import { keyForSet, itemList } from './tests.js'
import { rescoreRecord } from './rescore.js'

// tag '' = no answer. `pageOf(n)` = the page item n is printed on. Returns the new record.
export function fixAnswer(test, rec, n, tag, pageOf = () => 1, now = new Date().toISOString()) {
  const want = keyForSet(test, rec.set || 'A').key[n - 1] || ''
  const a = tag ? { a: tag, st: 'ok', ok: want ? tag === want : null, fx: true } : { a: '', st: 'blank', ok: false, fx: true }
  const next = { ...rec, answers: { ...rec.answers, [n]: a }, updated: now }
  return reviewed(rescoreRecord(test, next, pageOf) || next, now) // the teacher looked at it
}
// The sheet is marked as looked at: no "Needs a look" any more (the score is left as it is).
export function reviewed(rec, now = new Date().toISOString()) {
  const pages = {}
  for (const [k, p] of Object.entries(rec.pages || {})) pages[k] = { ...p, look: false }
  return { ...rec, pages, status: 'ok', updated: now }
}
// The letters an item can take: the bubbles of its saved picture, else A, B, C... by the part's choices.
export function tagsOf(test, n, pics = []) {
  for (const p of pics) { const t = [...new Set((p.b || []).filter((b) => b[0] === n).map((b) => b[1]))]; if (t.length) return t }
  const it = itemList(test)[n - 1]
  return Array.from({ length: Math.min(8, Number(it?.part?.choices) || 4) }, (_, i) => String.fromCharCode(65 + i))
}
