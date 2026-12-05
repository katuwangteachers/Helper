// s31: the e-class record (DepEd Order 15, s. 2026, three terms). Per class and subject: Written/Oral Works,
// Product/Performance Tasks and Examinations (ST1, ST2, Term Exam) give an Initial Grade, then the Term Grade;
// the Final Grade is the average of the term grades. Pure functions only (no storage).
import { totalPoints, testName } from './tests.js'

export const ECR_TERMS = ['1', '2', '3']
// Two layouts. `n` = score columns of a component (SHS has 10 written works and 10 performance tasks).
const EXAMS = { key: 'ex', label: 'Examinations', short: 'EX', n: 3 }
export const LAYOUTS = {
  standard: [
    { key: 'ww', label: 'Written / Oral Works', short: 'WW', n: 5 },
    { key: 'pt', label: 'Product / Performance Tasks', short: 'PT', n: 3 },
    EXAMS,
  ],
  // GMRC / Values Education: written works and performance tasks are split by domain.
  gmrc: [
    { key: 'wwc', label: 'Written Works: Cognitive', short: 'WW Cognitive', n: 5 },
    { key: 'wwa', label: 'Written Works: Affective', short: 'WW Affective', n: 5 },
    { key: 'ptc', label: 'Performance Tasks: Cognitive', short: 'PT Cognitive', n: 3 },
    { key: 'pta', label: 'Performance Tasks: Affective', short: 'PT Affective', n: 3 },
    { key: 'ptb', label: 'Performance Tasks: Behavioral', short: 'PT Behavioral', n: 3 },
    EXAMS,
  ],
}
export const layoutOf = (presetId) => (presetId === 'gmrc' ? 'gmrc' : 'standard')
// The components of a record, in the same order as rec.weights.
export const compsOf = (rec) => LAYOUTS[layoutOf(rec.preset)]
// Parts a subject graded in parts starts with.
export const MAPEH_GROUP = ['Music and Arts', 'PE and Health']
export const EXAM_NAMES = ['ST1', 'ST2', 'TE']

// ---- weights (DO 15, s. 2026) ----
export const PRESETS = [
  { id: 'core', level: 'basic', label: 'Languages, Math, Science, AP, Makabansa', weights: [20, 50, 30], split: [30, 30, 40] },
  { id: 'skills', level: 'basic', label: 'EPP / TLE and MAPEH', weights: [20, 60, 20], split: [30, 30, 40] },
  { id: 'gmrc', level: 'basic', label: 'GMRC / Values Education (by domain)', weights: [10, 10, 10, 10, 30, 30], split: [30, 30, 40] },
  { id: 'shs-core', level: 'shs', label: 'SHS core and other academic electives', weights: [20, 50, 30], split: [30, 30, 40] },
  { id: 'shs-field', level: 'shs', label: 'Field exposure, arts apprenticeship, creative production', weights: [15, 70, 15], split: [0, 0, 100] },
  { id: 'shs-sports', level: 'shs', label: 'Arts, sports, health and wellness electives', weights: [20, 60, 20], split: [30, 30, 40] },
  { id: 'shs-research', level: 'shs', label: 'Research electives, design and innovation', weights: [40, 60, 0], split: [30, 30, 40] },
  { id: 'shs-techpro', level: 'shs', label: 'TechPro electives', weights: [15, 65, 20], split: [30, 30, 40] },
  { id: 'shs-immersion', level: 'shs', label: 'Work immersion', weights: [20, 80, 0], split: [30, 30, 40] },
]
const gradeNum = (g) => { const n = parseInt(String(g ?? ''), 10); return Number.isFinite(n) ? n : 0 }
export const isShsGrade = (g) => gradeNum(g) >= 11
export const presetsFor = (grade) => PRESETS.filter((p) => p.level === (isShsGrade(grade) ? 'shs' : 'basic'))
// Kindergarten and Grade 1 are graded with descriptions, not numbers.
export const isDescriptiveGrade = (grade) => String(grade ?? '').trim() !== '' && gradeNum(grade) <= 1

export function guessPreset(grade, subject) {
  const s = String(subject || '').trim().toLowerCase()
  if (isShsGrade(grade)) {
    if (/immersion/.test(s)) return 'shs-immersion'
    if (/research|design and innovation/.test(s)) return 'shs-research'
    if (/field (exposure|experience)|apprenticeship|creative production/.test(s)) return 'shs-field'
    if (/^(human movement|pe [12]\b|sports )|physical education/.test(s)) return 'shs-sports'
    if (/graphic design|illustration|animation|computer (systems|programming)|contact center|servicing|installation|drafting|welding|construction|carpentry|handicraft|garments|beauty|bakery|hotel|tourism|food and beverage|kitchen|hairdressing|caregiving/.test(s)) return 'shs-techpro'
    return 'shs-core'
  }
  if (/\b(gmrc|esp)\b|values education|pagpapakatao|good manners/.test(s)) return 'gmrc'
  return /\b(epp|tle|mapeh)\b|technology and livelihood|music|physical education|^pe\b|^health$/.test(s) ? 'skills' : 'core'
}

// ---- grades ----
// Adjusted transmutation table for SY 2026-2027: [initial grade from, term grade].
export const ADJUSTED_ROWS = [
  [99.5, 100], [98.32, 99], [97.14, 98], [95.96, 97], [94.78, 96], [93.6, 95], [92.42, 94], [91.24, 93], [90.06, 92], [88.88, 91],
  [87.7, 90], [86.52, 89], [85.34, 88], [84.16, 87], [82.98, 86], [81.8, 85], [80.62, 84], [79.44, 83], [78.26, 82], [77.08, 81],
  [75.9, 80], [74.72, 79], [73.54, 78], [72.36, 77], [71.18, 76], [70, 75], [65.34, 74], [60.67, 73], [56.01, 72], [51.34, 71],
  [46.67, 70], [42.01, 69], [37.34, 68], [32.68, 67], [28.01, 66], [23.35, 65], [18.68, 64], [14.01, 63], [9.35, 62], [4.68, 61], [0, 60],
]
// From SY 2027-2028 grades are zero-based: no table, only rounding (lowest reported grade 60).
export const isZeroBased = (schoolYear) => parseInt(String(schoolYear || ''), 10) >= 2027

export function termGrade(initial, schoolYear) {
  if (initial === null || initial === undefined || !Number.isFinite(initial)) return null
  const x = Math.max(0, Math.min(100, initial))
  if (isZeroBased(schoolYear)) return Math.max(60, Math.round(x))
  return ADJUSTED_ROWS.find(([from]) => x >= from)[1]
}

export const DESCRIPTORS = [
  { label: 'Advancing', min: 90, range: '90-100' },
  { label: 'Benchmarking', min: 80, range: '80-89' },
  { label: 'Connecting', min: 75, range: '75-79' },
  { label: 'Developing', min: 65, range: '65-74' },
  { label: 'Emerging', min: 0, range: '0-64' },
]
export const descriptorOf = (g) => (g === null || g === undefined ? '' : DESCRIPTORS.find((d) => g >= d.min).label)

// ---- the saved record (one per class and subject, kept in the `meta` store) ----
export const subjectSlug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'subject'
export const ecrPrefix = (classId) => `ecr:${classId}:`
export const ecrId = (classId, subject) => `${ecrPrefix(classId)}${subjectSlug(subject)}`

export const colCount = (grade, comp) => (comp.key !== 'ex' && isShsGrade(grade) ? 10 : comp.n)
const emptyCol = () => ({ hps: '', title: '', testId: '' })

export function cleanRecord(saved, { classId, subject, grade, fallbackPreset = '' }) {
  const custom = saved?.preset === 'custom'
  const preset = custom ? null : PRESETS.find((p) => p.id === saved?.preset) || PRESETS.find((p) => p.id === (fallbackPreset || guessPreset(grade, subject)))
  const keep = (v, d) => (Array.isArray(v) && v.length === d.length && !weightError(v) ? v.map(Number) : [...d])
  const comps = LAYOUTS[layoutOf(preset?.id)]
  const terms = {}
  for (const t of ECR_TERMS) {
    const sheet = saved?.terms?.[t] || {}
    const cols = {}
    // never drop a saved column (a changed layout or grade level keeps what was typed)
    for (const key of new Set([...comps.map((c) => c.key), ...Object.keys(sheet.cols || {})])) {
      const comp = comps.find((c) => c.key === key)
      const had = Array.isArray(sheet.cols?.[key]) ? sheet.cols[key] : []
      const n = Math.max(comp ? colCount(grade, comp) : 0, had.length)
      cols[key] = Array.from({ length: n }, (_, i) => ({ ...emptyCol(), ...(had[i] || {}) }))
    }
    terms[t] = { cols, scores: { ...(sheet.scores || {}) } }
  }
  const used = ECR_TERMS.filter((t) => !Array.isArray(saved?.termsUsed) || saved.termsUsed.includes(t))
  return {
    classId, subject: String(saved?.subject || subject || '').trim(),
    preset: preset ? preset.id : 'custom',
    weights: preset ? [...preset.weights] : keep(saved?.weights, [20, 50, 30]),
    split: preset ? [...preset.split] : keep(saved?.split, [30, 30, 40]),
    termsUsed: used.length ? used : [...ECR_TERMS],
    parts: cleanParts(saved?.parts),
    remarks: cleanRemarks(saved?.remarks),
    terms,
  }
}
// A saved record with nothing typed in it: no score, no column set up (highest score, title or linked test) and no remark.
// A record made of parts (MAPEH) is a container for other records, so it is never counted as empty.
export function isEmptyRecord(rec) {
  if (!rec || (Array.isArray(rec.parts) && rec.parts.length > 1)) return false
  if (Object.keys(rec.remarks || {}).length) return false
  for (const t of ECR_TERMS) {
    const sheet = rec.terms?.[t] || {}
    const typed = (v) => v !== undefined && v !== null && String(v).trim() !== ''
    if (Object.values(sheet.scores || {}).some((s) => s && Object.values(s).some(typed))) return false
    for (const list of Object.values(sheet.cols || {})) if ((list || []).some((c) => c && (typed(c.hps) || typed(c.title) || typed(c.testId)))) return false
  }
  return true
}
// Remarks the teacher typed on the final grades, by learner id. A learner with none gets the automatic one (Passed / Did not meet 75).
export function cleanRemarks(map) {
  const out = {}
  if (map && typeof map === 'object') for (const [id, v] of Object.entries(map)) { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80); if (t) out[id] = t }
  return out
}
export function setRemark(rec, learnerId, text) {
  const next = { ...cleanRemarks(rec.remarks) }
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (t) next[learnerId] = t; else delete next[learnerId]
  return { ...rec, remarks: next }
}
export function cleanParts(list) {
  const seen = new Map()
  for (const p of Array.isArray(list) ? list : []) { const t = String(p).replace(/\s+/g, ' ').trim(); if (t && !seen.has(subjectSlug(t))) seen.set(subjectSlug(t), t) }
  return [...seen.values()]
}

// Weights that add to 100, or a plain-words problem.
export function weightError(list) {
  const n = list.map((v) => (String(v).trim() === '' ? NaN : Number(v)))
  if (n.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) return 'Use numbers from 0 to 100.'
  const total = n.reduce((a, b) => a + b, 0)
  if (Math.abs(total - 100) > 0.001) return `The weights must add up to 100 (now ${Math.round(total * 100) / 100}).`
  return ''
}

const num = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null }
export { num as parseScore }

// Problem with a typed score ('' = fine; an empty box is fine and clears the score).
export function entryError(text, hps) {
  if (String(text ?? '').trim() === '') return ''
  const v = num(text)
  if (v === null) return 'Use numbers only, for example 18 or 17.5.'
  if (v > hps) return `The score cannot be more than ${hps}.`
  return ''
}

export function setScore(rec, term, learnerId, key, text) {
  const sheet = rec.terms[term]
  const mine = { ...(sheet.scores[learnerId] || {}) }
  const v = num(text)
  if (v === null) delete mine[key]
  else mine[key] = Math.round(v * 100) / 100
  const scores = { ...sheet.scores, [learnerId]: mine }
  if (!Object.keys(mine).length) delete scores[learnerId]
  return { ...rec, terms: { ...rec.terms, [term]: { ...sheet, scores } } }
}

// Highest possible score of a column: from the linked test, else typed. 0 = column not used.
export function columnHps(col, testsById) {
  if (col.testId) { const t = testsById.get(col.testId); return t ? totalPoints(t) || 0 : 0 }
  return Number(col.hps) > 0 ? Number(col.hps) : 0
}

// A change to a column; returns { rec } or { error }.
export function setColumn(rec, term, comp, i, { hps, title, testId }) {
  const sheet = rec.terms[term]
  const key = `${comp}${i}`
  if (!testId) {
    const h = num(hps)
    if (String(hps ?? '').trim() !== '' && !(h > 0)) return { error: 'The highest possible score must be a number above 0.' }
    const over = Object.values(sheet.scores).filter((s) => s[key] !== undefined && (!(h > 0) || s[key] > h)).length
    if (over) return { error: h > 0 ? `${over} saved score(s) in this column are above ${h}. Fix them first.` : `This column has ${over} score(s). Use "Clear column" to remove them.` }
  }
  const list = sheet.cols[comp].map((c, j) => (j === i ? { hps: testId ? '' : num(hps) ?? '', title: String(title || '').trim(), testId: testId || '' } : c))
  return { rec: { ...rec, terms: { ...rec.terms, [term]: { ...sheet, cols: { ...sheet.cols, [comp]: list } } } } }
}

export function clearColumn(rec, term, comp, i) {
  const sheet = rec.terms[term]
  const key = `${comp}${i}`
  const scores = {}
  for (const [id, s] of Object.entries(sheet.scores)) { const { [key]: _gone, ...rest } = s; if (Object.keys(rest).length) scores[id] = rest }
  const list = sheet.cols[comp].map((c, j) => (j === i ? emptyCol() : c))
  return { ...rec, terms: { ...rec.terms, [term]: { cols: { ...sheet.cols, [comp]: list }, scores } } }
}

// Tests of this class, term and subject (or with no subject) that no column of the term uses yet.
export function freeTests(rec, term, tests) {
  const used = new Set(compsOf(rec).flatMap(({ key }) => rec.terms[term].cols[key].map((c) => c.testId)))
  const want = subjectSlug(rec.subject)
  return tests.filter((t) => t.classId === rec.classId && String(t.term) === term && !used.has(t.id) && (!String(t.subject || '').trim() || subjectSlug(t.subject) === want))
    .slice().reverse() // listTests is newest first
}

// Puts free tests in empty columns: "term exam" in TE, "summative" in ST1 / ST2, "performance" in PT, the rest in WW.
export function placeTests(rec, term, tests, split = rec.split) {
  let out = rec
  let left = 0
  for (const t of freeTests(rec, term, tests)) {
    const name = testName(t).toLowerCase()
    const cols = out.terms[term].cols
    const open = (comp, i) => !cols[comp][i].testId && !(Number(cols[comp][i].hps) > 0)
    let spot = null
    if (/(term|periodical|quarter(ly)?)\s*(exam|assessment|test)/.test(name)) spot = open('ex', 2) ? ['ex', 2] : null
    else if (/summative|\bst\s*[12]\b/.test(name)) { const i = [0, 1].find((j) => split[j] > 0 && open('ex', j)); spot = i === undefined ? null : ['ex', i] }
    else {
      const kind = /performance|project|\bpt\s*\d/.test(name) ? 'pt' : 'ww'
      const comp = layoutOf(out.preset) === 'gmrc' ? `${kind}c` : kind
      const i = cols[comp].findIndex((_, j) => open(comp, j))
      spot = i < 0 ? null : [comp, i]
    }
    if (!spot) { left++; continue }
    out = setColumn(out, term, spot[0], spot[1], { testId: t.id, title: testName(t) }).rec
  }
  return { rec: out, left }
}

// What one learner has in one column. mark: '' | 'A' (absent, counts 0) | 'Exc.' (left out) | 'no key'.
export function entryOf(sheet, comp, i, learnerId, testsById, scoreBy) {
  const col = sheet.cols[comp][i]
  const hps = columnHps(col, testsById)
  if (col.testId) {
    const s = scoreBy.get(`${col.testId}|${learnerId}`)
    if (!s || !hps) return { hps, value: null, mark: '', linked: true }
    if (s.absent === 'excused') return { hps, value: null, mark: 'Exc.', linked: true }
    if (s.absent) return { hps, value: null, mark: 'A', linked: true }
    if (s.score === null || s.score === undefined) return { hps, value: null, mark: 'no key', linked: true }
    return { hps, value: s.score, mark: '', linked: true }
  }
  const v = sheet.scores[learnerId]?.[`${comp}${i}`]
  return { hps, value: v === undefined ? null : v, mark: '', linked: false }
}

const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100

// One learner's row of a term sheet.
export function computeRow(rec, term, learnerId, testsById, scoreBy, schoolYear) {
  const sheet = rec.terms[term]
  const parts = {}
  let sum = 0
  let complete = true
  compsOf(rec).forEach(({ key }, c) => {
    const weight = rec.weights[c]
    const entries = sheet.cols[key].map((_, i) => entryOf(sheet, key, i, learnerId, testsById, scoreBy))
    const used = entries.map((e, i) => ({ ...e, i })).filter((e) => e.hps > 0 && e.mark !== 'Exc.' && (key !== 'ex' || rec.split[e.i] > 0))
    const has = used.some((e) => e.value !== null || e.mark === 'A')
    const total = used.reduce((n, e) => n + (e.value || 0), 0)
    const max = used.reduce((n, e) => n + e.hps, 0)
    let ps = null
    if (has && max) {
      if (key === 'ex') {
        const w = used.reduce((n, e) => n + rec.split[e.i], 0)
        ps = used.reduce((n, e) => n + ((e.value || 0) / e.hps) * rec.split[e.i], 0) / w * 100
      } else ps = (total / max) * 100
    }
    const ws = ps === null ? null : (ps * weight) / 100
    if (weight > 0) { if (ws === null) complete = false; else sum += ws }
    parts[key] = { entries, total: has ? round2(total) : null, ps: ps === null ? null : round2(ps), ws: ws === null ? null : round2(ws) }
  })
  const initial = complete ? round2(sum) : null
  const grade = termGrade(initial, schoolYear)
  return { parts, initial, grade, descriptor: descriptorOf(grade) }
}

// Components that carry weight but have no column set up yet, and exams still missing.
export function missingParts(rec, term, testsById) {
  const out = []
  compsOf(rec).forEach(({ key, label }, c) => {
    if (!rec.weights[c]) return
    const cols = rec.terms[term].cols[key]
    if (key === 'ex') {
      const gone = EXAM_NAMES.filter((_, i) => rec.split[i] > 0 && !columnHps(cols[i], testsById))
      if (gone.length) out.push(gone.join(', '))
    } else if (!cols.some((col) => columnHps(col, testsById))) out.push(label)
  })
  return out
}

const mean = (list) => (list.length ? round2(list.reduce((n, v) => n + v, 0) / list.length) : null)
// Counts per descriptor and average grade, boys / girls / all.
export function gradeSummary(rows) {
  const pick = (sex) => rows.filter((r) => r.grade !== null && (!sex || (sex === 'F' ? r.learner.sex === 'F' : r.learner.sex !== 'F')))
  const groups = [pick('M'), pick('F'), pick('')]
  return {
    counts: DESCRIPTORS.map((d) => ({ ...d, n: groups.map((g) => g.filter((r) => descriptorOf(r.grade) === d.label).length) })),
    average: groups.map((g) => mean(g.map((r) => r.grade))),
  }
}

export function termRows(rec, term, learners, testsById, scoreBy, schoolYear) {
  return learners.map((learner) => ({ learner, ...computeRow(rec, term, learner.id, testsById, scoreBy, schoolYear) }))
}

const autoRemark = (grade) => (grade === null ? '' : grade >= 75 ? 'Passed' : 'Did not meet 75')

// Final grade: average of the grades of every term the subject runs, rounded. Blank until all of them are in.
export function finalRows(rec, learners, testsById, scoreBy, schoolYear) {
  return learners.map((learner) => {
    const terms = ECR_TERMS.map((t) => (rec.termsUsed.includes(t) ? computeRow(rec, t, learner.id, testsById, scoreBy, schoolYear).grade : null))
    const got = rec.termsUsed.map((t) => terms[Number(t) - 1])
    const grade = got.every((g) => g !== null) ? Math.round(got.reduce((n, g) => n + g, 0) / got.length) : null
    return { learner, terms, grade, descriptor: descriptorOf(grade), auto: autoRemark(grade), remarks: rec.remarks?.[learner.id] || autoRemark(grade) }
  })
}

// A subject graded in parts (MAPEH, paired TLE): the grade of a term is the plain average of the parts' term grades,
// rounded; blank until every part has one. The final grade is the average of those term grades.
export function groupRows(rec, partRecs, learners, testsById, scoreBy, schoolYear) {
  const avg = (list) => (list.length && list.every((g) => g !== null) ? Math.round(list.reduce((n, g) => n + g, 0) / list.length) : null)
  return learners.map((learner) => {
    const parts = partRecs.map((p) => ECR_TERMS.map((t) => computeRow(p, t, learner.id, testsById, scoreBy, schoolYear).grade))
    const terms = ECR_TERMS.map((_, i) => (rec.termsUsed.includes(ECR_TERMS[i]) ? avg(parts.map((p) => p[i])) : null))
    const grade = avg(rec.termsUsed.map((t) => terms[Number(t) - 1]))
    return { learner, parts, terms, grade, descriptor: descriptorOf(grade), auto: autoRemark(grade), remarks: rec.remarks?.[learner.id] || autoRemark(grade) }
  })
}
