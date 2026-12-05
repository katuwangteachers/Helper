// accounts A8c: pure helpers for saving class records to the school-year API (no storage, so they run in node tests).
// The screens save the WHOLE record after every change. The server can take one typed score (`/cell`) or one tapped level (`/mark`),
// which writes one row instead of the whole sheet. These functions tell which case a change is.
import { ECR_TERMS } from './ecr.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// What the server needs of a class record (the screen's record also has classId, which the URL carries).
export const toApiEcr = (r) => ({ subject: r.subject, preset: r.preset, weights: r.weights, split: r.split, termsUsed: r.termsUsed, parts: r.parts, terms: r.terms })
// A descriptive record: `next` (the counter for new competency ids) is not saved; the server works it out again.
export const toApiDesc = (r) => ({
  subject: r.subject, termsUsed: r.termsUsed,
  terms: Object.fromEntries(ECR_TERMS.map((t) => [t, { comps: r.terms?.[t]?.comps || [], marks: r.terms?.[t]?.marks || {} }])),
})

const without = (rec, field) => ({ ...rec, terms: Object.fromEntries(Object.entries(rec.terms || {}).map(([t, s]) => { const { [field]: _gone, ...rest } = s || {}; return [t, rest] })) })

// The ONE score that differs between two class records, or null when nothing differs, or more than one thing differs.
// -> { term, learnerId, key: 'ww0', value: 17.5 | null }
export function oneCellChange(prev, next) {
  if (!prev || !next || !same(without(prev, 'scores'), without(next, 'scores'))) return null
  const found = []
  for (const t of ECR_TERMS) {
    const a = prev.terms?.[t]?.scores || {}, b = next.terms?.[t]?.scores || {}
    for (const learnerId of new Set([...Object.keys(a), ...Object.keys(b)])) {
      for (const key of new Set([...Object.keys(a[learnerId] || {}), ...Object.keys(b[learnerId] || {})])) {
        const x = a[learnerId]?.[key], y = b[learnerId]?.[key]
        if (x !== y) found.push({ term: t, learnerId, key, value: y === undefined ? null : y })
        if (found.length > 1) return null
      }
    }
  }
  return found.length === 1 ? found[0] : null
}

// The ONE level that differs between two descriptive records. -> { term, learnerId, compId, level: 'B' | 'D' | 'C' | '' }
export function oneMarkChange(prev, next) {
  if (!prev || !next || !same(without(prev, 'marks'), without(next, 'marks'))) return null
  const found = []
  for (const t of ECR_TERMS) {
    const a = prev.terms?.[t]?.marks || {}, b = next.terms?.[t]?.marks || {}
    for (const learnerId of new Set([...Object.keys(a), ...Object.keys(b)])) {
      for (const compId of new Set([...Object.keys(a[learnerId] || {}), ...Object.keys(b[learnerId] || {})])) {
        const x = a[learnerId]?.[compId], y = b[learnerId]?.[compId]
        if (x !== y) found.push({ term: t, learnerId, compId, level: y || '' })
        if (found.length > 1) return null
      }
    }
  }
  return found.length === 1 ? found[0] : null
}
