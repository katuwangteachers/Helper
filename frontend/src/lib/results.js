// s26: test results per learner (class result report and result slips).
// One row per learner of the test's class: checked score, typed score, absent / excused, or nothing yet.
import { cellOf } from './record.js'
import { summarize, levelOf, DEFAULT_PASS } from './mps.js'
import { sortLearners, learnerName } from './classes.js'

export const REMARKS = { pass: 'Passed', below: 'Below passing', absent: 'Absent', excused: 'Excused', none: 'No score yet' }

// Item numbers (as printed on the paper) the learner got wrong. Only checked papers have answers.
export function missedItems(rec) {
  if (!rec || rec.manual || !rec.answers) return []
  return Object.entries(rec.answers).filter(([, a]) => a && a.ok === false).map(([n]) => Number(n)).sort((a, b) => a - b)
}

// `grade` (optional): a function percent -> transmuted grade (see lib/transmute.js); rows then carry `grade`.
export function resultRows({ test, learners, records, pass = DEFAULT_PASS, grade = null }) {
  const by = new Map(records.map((r) => [r.learnerId, r]))
  const rows = sortLearners(learners, true).map((learner) => {
    const rec = by.get(learner.id) || null
    const c = cellOf(rec, test)
    const scored = c.pct !== null
    const remark = scored ? (c.pct >= pass ? REMARKS.pass : REMARKS.below) : c.kind === 'absent' ? REMARKS.absent : c.kind === 'excused' ? REMARKS.excused : REMARKS.none
    return { learner, name: learnerName(learner), kind: c.kind, score: scored ? c.score : null, total: scored ? c.total : 0, pct: c.pct, level: scored ? levelOf(c.pct) : '', grade: scored && grade ? grade(c.pct) : null, remark, missed: scored && c.kind === 'score' ? missedItems(rec) : [], set: rec?.set || '' }
  })
  const scored = rows.filter((r) => r.pct !== null)
  const summary = summarize(scored.map((r) => r.pct), pass)
  const count = (k) => rows.filter((r) => r.kind === k).length
  const mpsGrade = grade && summary.mps !== null ? grade(summary.mps) : null
  return { rows, scored, summary, hasGrade: !!grade, mpsGrade, counts: { absent: count('absent'), excused: count('excused'), none: rows.filter((r) => r.kind === 'none' || r.kind === 'nokey').length } }
}

export const classResultCsv = (res) => {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const g = !!res.hasGrade
  const lines = [['Learner', 'LRN', 'Sex', 'Score', 'Total', 'Percent', ...(g ? ['Grade'] : []), 'Level', 'Remark'].map(q).join(',')]
  for (const r of res.rows) lines.push([r.name, r.learner.lrn || '', r.learner.sex || '', r.score ?? '', r.score === null ? '' : r.total, r.pct ?? '', ...(g ? [r.grade ?? ''] : []), r.level, r.remark].map(q).join(','))
  const s = res.summary
  lines.push(['MPS %', '', '', '', '', s.mps ?? '', ...(g ? [res.mpsGrade ?? ''] : []), s.level, ''].map(q).join(','))
  lines.push(['Passing rate %', '', '', '', '', s.passRate ?? '', ...(g ? [''] : []), '', ''].map(q).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

// Text for "Items to review": "3, 7, 12" (or a plain phrase).
export const missedText = (r) => (r.kind !== 'score' ? '' : r.missed.length ? r.missed.join(', ') : 'None. All answered correctly.')
