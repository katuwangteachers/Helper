// Consolidator s6: the school-wide report (subjects x grade levels, average, comparative report, analysis) and its page text.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gradeCell, matrix, summary, analysis, matrixDoc, analysisDoc, bandOf } from '../lib/consolidateMatrix.js'
import { flatten } from '../lib/consolidate.js'
import { makeT } from '../lib/lang.js'

const per = { n: '2', w: 'Quarter', x: 'SECOND QUARTER' }
const rep = (sec, subj, n, tot, hps, extra = {}) => ({ sec, subj, ip: '', per, n, tot, hps, hso: hps - 5, lso: 4, grade: sec.split(' ')[0], ...extra })
const reports = [
  rep('7 - A', 'ENGLISH', 48, 1457, 50), // mean 30.35 -> MPS 60.71 (the Easential figures for Grade 7 English)
  rep('8 - A', 'ENGLISH', 20, 600, 50), rep('8 - B', 'ENGLISH', 12, 360, 50, { hso: 49, lso: 2 }), // pooled: 32 cases, mean 30.00 -> 60
  rep('7 - A', 'MATHEMATICS', 53, 1305, 50), rep('8 - A', 'MATHEMATICS', 60, 1250, 50),
  rep('7 - A', 'MUSIC AND ARTS', 52, 702, 25), // only Grade 7
]

test('a grade pools its sections: cases added, mean = total / cases, HSO highest, LSO lowest, most common HPS', () => {
  const c = gradeCell([reports[1], reports[2]])
  assert.deepEqual([c.cases, c.hps, c.hso, c.lso, c.mean, c.mps, c.sections], [32, 50, 49, 2, 30, 60, 2])
  assert.equal(gradeCell([]), null); assert.equal(gradeCell([{ n: 0, tot: 0, hps: 50 }]), null)
  assert.equal(gradeCell([reports[0]]).mps, 60.71)
})
test('matrix: subjects and grades in order; the average is one vote per grade level that has cases', () => {
  const m = matrix(reports)
  assert.deepEqual(m.grades, ['7', '8']); assert.deepEqual(m.rows.map((r) => r.subj), ['ENGLISH', 'MATHEMATICS', 'MUSIC AND ARTS'])
  const eng = m.rows[0]
  assert.equal(eng.avg.cases, 80); assert.equal(eng.avg.mps, 60.36) // (60.71 + 60) / 2, not weighted by cases
  const music = m.rows[2]; assert.equal(music.cells['8'], null); assert.equal(music.avg.mps, 54) // 702 / 52 / 25
  assert.equal(matrix(reports, { ip: 'only' }).rows.length, 0)
})
test('summary: school average, highest and lowest subject, top and lowest grade, subjects below 50', () => {
  const s = summary(matrix(reports))
  assert.equal(s.high.subj, 'ENGLISH'); assert.equal(s.low.subj, 'MATHEMATICS'); assert.equal(s.topGrade.grade, '7')
  assert.equal(s.lowGrade.grade, '8'); assert.deepEqual(s.needs.map((r) => r.subj), ['MATHEMATICS']); assert.equal(s.band.id, 'mid')
  assert.equal(summary({ grades: [], rows: [] }), null)
  assert.equal(bandOf(75).label, 'Mastered'); assert.equal(bandOf(74.99).label, 'Nearly Mastered'); assert.equal(bandOf(49.9).label, 'Not Mastered')
})
test('analysis: written summary, ranking, level counts, population SD across grades, biggest drop', () => {
  const a = analysis(matrix(reports))
  assert.equal(a.ranked[0].subj, 'ENGLISH'); assert.match(a.text, /ENGLISH is the strongest learning area/); assert.match(a.text, /MATHEMATICS is the weakest/)
  const eng = a.compare[0]; assert.equal(eng.sd, 0.36) // MPS 60.71 and 60: SD = 0.355
  assert.equal(a.compare[2].sd, null)
  // the Easential figures: English 60.71, 60.12, 51.88, 57.60 -> SD 3.49
  const m4 = { grades: ['7', '8', '9', '10'], rows: [{ subj: 'ENGLISH', cells: { 7: { mps: 60.71, mean: 30, cases: 1 }, 8: { mps: 60.12, mean: 30, cases: 1 }, 9: { mps: 51.88, mean: 30, cases: 1 }, 10: { mps: 57.6, mean: 30, cases: 1 } }, avg: { cases: 4, mean: 30, mps: 57.58 } }] }
  assert.equal(analysis(m4).compare[0].sd, 3.49)
})
test('documents: the matrix has 6 columns per grade plus the average; the analysis has the three parts', () => {
  const m = matrix(reports)
  const d = matrixDoc({ m, periodText: 'Quarter 2', year: '2026-2027' })
  assert.equal(d.landscape, true); assert.equal(d.sections[0].head.length, 1 + 2 * 6 + 3); assert.ok(d.sections[0].rows.every((r) => r.length === d.sections[0].head.length))
  assert.ok(d.sections[1].rows.some((r) => r[0] === 'Highest-performing subject'))
  assert.deepEqual(analysisDoc({ m, periodText: '', year: '' }).sections.map((s) => s.heading), ['Analysis', 'Learning areas ranked by MPS', 'Grade-level comparison'])
  assert.equal(flatten([{ id: 'a', name: 'a', at: '2026-01-01', reports }]).reports.length, 6)
})
test('the report view has Filipino lines for its text', () => {
  const t = makeT('fil'); const src = readFileSync(new URL('../pages/ConsolidateReport.jsx', import.meta.url), 'utf8')
  for (const k of src.matchAll(/tr\('([^']+)'\)/g)) assert.notEqual(t(k[1]), k[1], k[1])
})
