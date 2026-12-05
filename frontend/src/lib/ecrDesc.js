// s31b: the descriptive class record for Kindergarten and Grade 1 (no numbers: each learner gets a level per
// competency, then a rating for the term). Per class and learning area, kept in the `meta` store as ecd:<class>:<subject>.
// Pure functions only (no storage), so they run in node tests.
import { ECR_TERMS, subjectSlug } from './ecr.js'
import { bandRows } from './ecrSheet.js'

// The levels, lowest first. A mark is one of these codes. (Confirm the words your school uses, see todo.md.)
export const SCALE = [
  { code: 'B', label: 'Beginning', pts: 1 },
  { code: 'D', label: 'Developing', pts: 2 },
  { code: 'C', label: 'Consistent', pts: 3 },
]
export const MAX_COMPS = 30
const levelOf = (code) => SCALE.find((l) => l.code === code) || null
export const descPrefix = (classId) => `ecd:${classId}:`
export const descId = (classId, subject) => `${descPrefix(classId)}${subjectSlug(subject)}`
const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const idNum = (id) => Number(String(id).slice(1)) || 0

export function cleanDesc(saved, { classId, subject }) {
  const terms = {}
  for (const t of ECR_TERMS) {
    const s = saved?.terms?.[t] || {}
    const seen = new Set()
    const comps = []
    for (const c of Array.isArray(s.comps) ? s.comps : []) {
      const name = tidy(c?.name); const id = String(c?.id || '')
      if (!name || !id || seen.has(id)) continue
      seen.add(id); comps.push({ id, name })
    }
    const marks = {}
    for (const [lid, m] of Object.entries(s.marks || {})) {
      const mine = {}
      for (const c of comps) if (levelOf(m?.[c.id])) mine[c.id] = m[c.id]
      if (Object.keys(mine).length) marks[lid] = mine
    }
    terms[t] = { comps, marks, next: Math.max(Number(s.next) || 1, 1, ...comps.map((c) => idNum(c.id) + 1)) }
  }
  const used = ECR_TERMS.filter((t) => !Array.isArray(saved?.termsUsed) || saved.termsUsed.includes(t))
  return { kind: 'desc', classId, subject: tidy(saved?.subject || subject), termsUsed: used.length ? used : [...ECR_TERMS], terms }
}

const withTerm = (rec, term, sheet) => ({ ...rec, terms: { ...rec.terms, [term]: sheet } })

// Competencies typed or pasted, one per line (a leading "1." or "-" is dropped; a name already in the term is skipped).
export function addCompetencies(rec, term, text) {
  const sheet = rec.terms[term]
  const have = new Set(sheet.comps.map((c) => subjectSlug(c.name)))
  const comps = [...sheet.comps]
  let next = sheet.next
  let skipped = 0
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const name = tidy(line.replace(/^\s*(\d+[.)]|[-•*])\s+/, ''))
    if (!name) continue
    const key = subjectSlug(name)
    if (have.has(key) || comps.length >= MAX_COMPS) { skipped++; continue }
    have.add(key); comps.push({ id: `c${next++}`, name })
  }
  return { rec: withTerm(rec, term, { ...sheet, comps, next }), added: comps.length - sheet.comps.length, skipped }
}

export function renameCompetency(rec, term, id, name) {
  const sheet = rec.terms[term]
  const n = tidy(name)
  if (!n) return { error: 'Type the competency.' }
  if (sheet.comps.some((c) => c.id !== id && subjectSlug(c.name) === subjectSlug(n))) return { error: 'This term already has that competency.' }
  return { rec: withTerm(rec, term, { ...sheet, comps: sheet.comps.map((c) => (c.id === id ? { ...c, name: n } : c)) }) }
}

export function removeCompetency(rec, term, id) {
  const sheet = rec.terms[term]
  const marks = {}
  for (const [lid, m] of Object.entries(sheet.marks)) { const { [id]: _gone, ...rest } = m; if (Object.keys(rest).length) marks[lid] = rest }
  return withTerm(rec, term, { ...sheet, comps: sheet.comps.filter((c) => c.id !== id), marks })
}

export const marksIn = (rec, term, id) => Object.values(rec.terms[term].marks).filter((m) => m[id]).length

// code '' clears the mark.
export function setMark(rec, term, learnerId, compId, code) {
  const sheet = rec.terms[term]
  if (!sheet.comps.some((c) => c.id === compId) || (code !== '' && !levelOf(code))) return rec
  const mine = { ...(sheet.marks[learnerId] || {}) }
  if (code === '') delete mine[compId]; else mine[compId] = code
  const marks = { ...sheet.marks, [learnerId]: mine }
  if (!Object.keys(mine).length) delete marks[learnerId]
  return withTerm(rec, term, { ...sheet, marks })
}
export const setAllMarks = (rec, term, learnerIds, compId, code) => learnerIds.reduce((r, id) => setMark(r, term, id, compId, code), rec)
// A tap: empty, then Beginning, Developing, Consistent, then empty again.
export const nextMark = (code) => { const i = SCALE.findIndex((l) => l.code === code); return i + 1 >= SCALE.length ? '' : SCALE[i + 1].code }

export function setTermsUsed(rec, list) {
  const used = ECR_TERMS.filter((t) => list.includes(t))
  return used.length ? { ...rec, termsUsed: used } : rec
}

// Average of the points, rounded half up, back to a level.
const levelFromAvg = (avg) => SCALE[Math.min(SCALE.length, Math.max(1, Math.floor(avg + 0.5))) - 1]

// One learner in one term: a rating only when every competency of the term has a mark.
export function ratingRow(rec, term, learnerId) {
  const { comps, marks } = rec.terms[term]
  const mine = marks[learnerId] || {}
  const list = comps.map((c) => mine[c.id] || '')
  const done = list.filter(Boolean).length
  const full = comps.length > 0 && done === comps.length
  const avg = full ? list.reduce((n, code) => n + levelOf(code).pts, 0) / comps.length : null
  return { marks: list, done, total: comps.length, level: full ? levelFromAvg(avg) : null }
}
export const termRows = (rec, term, learners) => learners.map((learner) => ({ learner, ...ratingRow(rec, term, learner.id) }))

// Final rating: the average of the term ratings of the terms the subject runs; blank until all of them are in.
export function finalRows(rec, learners) {
  return learners.map((learner) => {
    const terms = ECR_TERMS.map((t) => (rec.termsUsed.includes(t) ? ratingRow(rec, t, learner.id).level : null))
    const got = rec.termsUsed.map((t) => terms[Number(t) - 1])
    const level = got.every(Boolean) ? levelFromAvg(got.reduce((n, l) => n + l.pts, 0) / got.length) : null
    return { learner, terms, level }
  })
}

// Counts per level, boys / girls / all (a learner with no sex set is counted with the boys, as in the numeric record).
export function descSummary(rows) {
  const pick = (sex) => rows.filter((r) => r.level && (!sex || (sex === 'F' ? r.learner.sex === 'F' : r.learner.sex !== 'F')))
  const groups = [pick('M'), pick('F'), pick('')]
  return { scaleLabel: 'Code', counts: SCALE.map((l) => ({ label: l.label, range: l.code, n: groups.map((g) => g.filter((r) => r.level.code === l.code).length) })) }
}

export const legend = () => `Levels: ${SCALE.map((l) => `${l.code} = ${l.label}`).join(', ')}`

// Same table shape as the numeric record, so the printed page and the Excel file are shared.
export function descTermTable({ rec, term, learners, name }) {
  const { comps } = rec.terms[term]
  const rows = termRows(rec, term, learners)
  const head = [[{ t: 'No.' }, { t: "LEARNER'S NAME" }, ...comps.map((c) => ({ t: c.name })), { t: 'Rating' }, { t: 'Descriptor' }]]
  const widths = [5, 34, ...comps.map((c) => Math.min(24, Math.max(10, Math.round(c.name.length / 2)))), 8, 14]
  const body = bandRows(rows, (r, no) => [no, name(r.learner), ...r.marks, r.level ? r.level.code : '', r.level ? r.level.label : ''], widths.length)
  return { head, body, widths, rows, summary: descSummary(rows) }
}

export function descFinalTable({ rec, learners, name }) {
  const used = ECR_TERMS.filter((t) => rec.termsUsed.includes(t))
  const head = [[{ t: 'No.' }, { t: "LEARNER'S NAME" }, ...used.map((t) => ({ t: `Term ${t}` })), { t: 'Final rating' }, { t: 'Descriptor' }]]
  const widths = [5, 34, ...used.map(() => 10), 12, 14]
  const rows = finalRows(rec, learners)
  const body = bandRows(rows, (r, no) => [no, name(r.learner), ...used.map((t) => r.terms[Number(t) - 1]?.code || ''), r.level ? r.level.code : '', r.level ? r.level.label : ''], widths.length)
  return { head, body, widths, rows, summary: descSummary(rows) }
}
