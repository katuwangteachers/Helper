// s21: the class record. One row per learner, one column per test; each cell is a checked paper, a typed (manual) score,
// or an absent / excused mark. Records live in the same `scores` store as checked papers (id sc_<test>_<learner>).
import { scoreId } from './scores.js'
import { totalPoints } from './tests.js'

const round1 = (x) => Math.round(x * 10) / 10
const round2 = (x) => Math.round(x * 100) / 100

export const ABSENT_KINDS = { absent: 'Absent', excused: 'Excused' }

// What a cell shows. kind: 'none' (nothing yet), 'nokey' (checked but no key yet), 'score' (checked), 'manual' (typed),
// 'absent', 'excused'.
export function cellOf(rec, test) {
  if (!rec) return { kind: 'none', score: null, total: 0, pct: null }
  if (rec.absent) return { kind: rec.absent, score: null, total: 0, pct: null }
  if (rec.score === null || rec.score === undefined) return { kind: 'nokey', score: null, total: 0, pct: null }
  const total = Number(rec.total) || totalPoints(test) || 0
  return { kind: rec.manual ? 'manual' : 'score', score: rec.score, total, pct: total > 0 ? round1((rec.score / total) * 100) : null }
}

// Plain-words problem with a typed score, or '' when it is fine. `total` = points of the test.
export function scoreError(text, total) {
  const t = String(text ?? '').trim().replace(',', '.')
  if (!t) return 'Type the score.'
  if (!/^\d+(\.\d+)?$/.test(t)) return 'Use numbers only, for example 38 or 37.5.'
  if (!(total > 0)) return 'This test has no points yet. Set the points on the Test page.'
  if (Number(t) > total) return `The score cannot be more than ${total}.`
  return ''
}

// The record to save for a typed score, or an absent / excused mark. `kind`: 'score' | 'absent' | 'excused'.
export function manualRecord({ test, learner, kind, score = '', previous = null, now = new Date().toISOString() }) {
  const base = { id: scoreId(test.id, learner.id), testId: test.id, learnerId: learner.id, classId: learner.classId || test.classId, schoolYear: test.schoolYear, set: '', pages: {}, answers: {}, updated: now }
  if (kind === 'absent' || kind === 'excused') return { ...base, score: null, total: 0, complete: true, status: kind, manual: true, absent: kind }
  return { ...base, score: round2(Number(String(score).replace(',', '.'))), total: totalPoints(test), complete: true, status: 'manual', manual: true, absent: '' }
}

// Rows for the table. `tests` in column order, `scores` = records of those tests.
export function recordTable({ learners, tests, scores }) {
  const by = new Map(scores.map((s) => [`${s.testId}|${s.learnerId}`, s]))
  const mean = (list) => (list.length ? round1(list.reduce((n, p) => n + p, 0) / list.length) : null)
  const rows = learners.map((learner) => {
    const cells = tests.map((t) => cellOf(by.get(`${t.id}|${learner.id}`), t))
    return { learner, cells, avg: mean(cells.filter((c) => c.pct !== null).map((c) => c.pct)) }
  })
  const stats = tests.map((t, i) => {
    const p = rows.map((r) => r.cells[i].pct).filter((v) => v !== null)
    return { count: p.length, mean: mean(p) }
  })
  return { rows, stats }
}

export const cellText = (c) => (c.kind === 'score' || c.kind === 'manual' ? `${c.score}/${c.total}` : c.kind === 'absent' ? 'A' : c.kind === 'excused' ? 'Exc.' : c.kind === 'nokey' ? 'no key' : '')

// CSV text of the table (Excel opens it). `name(l)` gives a learner's display name.
export function recordCsv({ table, tests, name, testLabel }) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = ['Learner', 'LRN', ...tests.map(testLabel), 'Average %']
  const lines = [head.map(q).join(',')]
  for (const r of table.rows) lines.push([name(r.learner), r.learner.lrn || '', ...r.cells.map(cellText), r.avg ?? ''].map(q).join(','))
  lines.push(['Class mean %', '', ...table.stats.map((s) => s.mean ?? ''), ''].map(q).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
