// s23: MPS (mean percentage score), proficiency levels, score spread and passing rate.
// Works from the `scores` records (checked papers and typed scores). Absent / excused marks and papers saved with no key are left out.
// Levels use the DepEd mastery scale for MPS (the NAT descriptors): 96-100 Mastered, 86-95 Closely approximating mastery,
// 66-85 Moving towards mastery, 35-65 Low mastery, 15-34 Very low mastery, 0-14 Absolutely no mastery.
import { cellOf } from './record.js'
import { testName } from './tests.js'
import { classLabel, gradeLabel, learnerName } from './classes.js'

export const DEFAULT_PASS = 75
export const LEVELS = [
  { min: 96, label: 'Mastered', range: '96-100' },
  { min: 86, label: 'Closely approximating mastery', range: '86-95' },
  { min: 66, label: 'Moving towards mastery', range: '66-85' },
  { min: 35, label: 'Low mastery', range: '35-65' },
  { min: 15, label: 'Very low mastery', range: '15-34' },
  { min: 0, label: 'Absolutely no mastery', range: '0-14' },
]
export const GROUPS = [{ id: 'test', label: 'Test' }, { id: 'class', label: 'Class (section)' }, { id: 'grade', label: 'Grade level' }, { id: 'subject', label: 'Subject' }]

const r1 = (x) => Math.round(x * 10) / 10
const r2 = (x) => Math.round(x * 100) / 100
export const levelIndex = (pct) => LEVELS.findIndex((l) => pct >= l.min)
export const levelOf = (pct) => (pct === null || pct === undefined ? '' : LEVELS[levelIndex(pct)].label)
export const cleanPass = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= 1 && n <= 100 ? n : DEFAULT_PASS }

// Spread: ten bars, 0-9 ... 90-100 (100 goes in the last bar).
export function histogram(pcts) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i === 9 ? 100 : i * 10 + 9, count: 0 }))
  for (const p of pcts) bins[Math.min(9, Math.max(0, Math.floor(p / 10)))].count++
  return bins
}

export function summarize(pcts, pass = DEFAULT_PASS) {
  const n = pcts.length
  const levels = LEVELS.map((l) => ({ ...l, count: 0, share: 0 }))
  if (!n) return { n: 0, mps: null, mean: null, median: null, sd: null, high: null, low: null, passCount: 0, passRate: null, level: '', levels, bins: histogram([]) }
  const sorted = [...pcts].sort((a, b) => a - b)
  const mean = pcts.reduce((s, p) => s + p, 0) / n
  const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2
  const sd = n > 1 ? Math.sqrt(pcts.reduce((s, p) => s + (p - mean) ** 2, 0) / (n - 1)) : null
  for (const p of pcts) levels[levelIndex(p)].count++
  for (const l of levels) l.share = r1((l.count / n) * 100)
  const passCount = pcts.filter((p) => p >= pass).length
  return { n, mps: r1(mean), mean: r1(mean), median: r1(median), sd: sd === null ? null : r2(sd), high: sorted[n - 1], low: sorted[0], passCount, passRate: r1((passCount / n) * 100), level: levelOf(mean), levels, bins: histogram(pcts) }
}

// One paper per learner and test. `term` is 'all' or '1' | '2' | '3'.
export function collectPapers({ tests, classes, scores, learners = [], term = 'all' }) {
  const testBy = new Map(tests.map((t) => [t.id, t])), clsBy = new Map(classes.map((c) => [c.id, c])), lrBy = new Map(learners.map((l) => [l.id, l]))
  const papers = []; const left = { absent: 0, noKey: 0 }
  for (const rec of scores) {
    const test = testBy.get(rec.testId)
    if (!test || (term !== 'all' && String(test.term) !== term)) continue
    const c = cellOf(rec, test)
    if (c.kind === 'absent' || c.kind === 'excused') { left.absent++; continue }
    if (c.pct === null) { left.noKey++; continue }
    papers.push({ id: rec.id, test, cls: clsBy.get(test.classId) || null, learner: lrBy.get(rec.learnerId) || null, pct: c.pct, score: c.score, total: c.total })
  }
  return { papers, left }
}

const keyOf = { test: (p) => p.test.id, class: (p) => p.test.classId || '-', grade: (p) => String(p.cls?.grade ?? '-'), subject: (p) => (p.test.subject || '').trim().toLowerCase() || '-' }
const labelOf = {
  test: (p) => `${testName(p.test)} (T${p.test.term})${p.cls ? ` · ${classLabel(p.cls)}` : ''}`,
  class: (p) => (p.cls ? classLabel(p.cls) : 'Unknown class'),
  grade: (p) => (p.cls ? gradeLabel(p.cls.grade) || 'No grade' : 'No grade'),
  subject: (p) => (p.test.subject || '').trim() || '(No subject)',
}
// Groups pool every paper in the group: its MPS is the mean of those papers' percentages.
export function groupPapers(papers, by = 'test', pass = DEFAULT_PASS) {
  const map = new Map()
  for (const p of papers) {
    const k = keyOf[by](p)
    if (!map.has(k)) map.set(k, { key: k, label: labelOf[by](p), papers: [] })
    map.get(k).papers.push(p)
  }
  const groups = [...map.values()].map((g) => ({ ...g, tests: new Set(g.papers.map((p) => p.test.id)).size, ...summarize(g.papers.map((p) => p.pct), pass) }))
  return by === 'test' ? groups : groups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
}

// Papers under the passing mark, lowest first.
export const needsHelp = (g, pass = DEFAULT_PASS, max = 10) =>
  g.papers.filter((p) => p.pct < pass).sort((a, b) => a.pct - b.pct).slice(0, max).map((p) => ({ name: p.learner ? learnerName(p.learner) : 'Unknown learner', test: testName(p.test), pct: p.pct, score: p.score, total: p.total }))

export function mpsCsv(groups, byLabel) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = [byLabel, 'Papers', 'MPS %', 'Level', 'Median %', 'SD', 'Highest %', 'Lowest %', 'Passing %']
  const lines = [head.map(q).join(',')]
  for (const g of groups) lines.push([g.label, g.n, g.mps ?? '', g.level, g.median ?? '', g.sd ?? '', g.high ?? '', g.low ?? '', g.passRate ?? ''].map(q).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

// ---- trend across tests and comparing sections (s25) ----
// Tests of a class in the order they were made (term first, then creation: test ids start with the time).
export function trendOf(papers, classId) {
  const mine = papers.filter((p) => p.test.classId === classId)
  const byTest = groupPapers(mine, 'test').sort((a, b) => String(a.papers[0].test.term).localeCompare(String(b.papers[0].test.term)) || String(a.key).localeCompare(String(b.key)))
  const tests = byTest.map((g, i) => ({ key: g.key, label: g.label.replace(/ · .*$/, ''), term: String(g.papers[0].test.term), n: g.n, mps: g.mps, passRate: g.passRate, level: g.level, delta: i && byTest[i - 1].mps !== null ? r1(g.mps - byTest[i - 1].mps) : null }))
  const byTerm = new Map()
  for (const p of mine) { const t = String(p.test.term); byTerm.set(t, [...(byTerm.get(t) || []), p.pct]) }
  const terms = [...byTerm.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([term, pcts]) => ({ term, ...summarize(pcts) }))
  return { tests, terms }
}

// Sections (classes) that took tests of the same subject (and the same term when `term` is given), side by side.
export function compareSections(papers, subject, term = '') {
  const want = String(subject || '').trim().toLowerCase()
  const list = papers.filter((p) => (p.test.subject || '').trim().toLowerCase() === want && (!term || String(p.test.term) === String(term)))
  return groupPapers(list, 'class').sort((a, b) => b.mps - a.mps)
}
