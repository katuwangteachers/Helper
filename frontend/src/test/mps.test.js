import test from 'node:test'
import assert from 'node:assert/strict'
import { levelOf, histogram, summarize, collectPapers, groupPapers, needsHelp, mpsCsv, cleanPass } from '../lib/mps.js'
import { emptyTest } from '../lib/tests.js'

const mk = (id, classId, subject, term = '1') => {
  const t = emptyTest(classId, '2026-2027', term); t.id = id; t.subject = subject
  t.parts = [{ id: 'p', type: 'mc', count: 10, points: 1, choices: 4, tagStyle: 'letters' }]
  return t
}
const rec = (testId, learnerId, score, extra = {}) => ({ id: `sc_${testId}_${learnerId}`, testId, learnerId, score, total: 10, ...extra })
const classes = [{ id: 'c1', grade: '8', section: 'Molave' }, { id: 'c2', grade: '9', section: 'Yakal' }]
const learners = [{ id: 'l1', lastName: 'Cruz', firstName: 'Juan', middleName: '' }, { id: 'l2', lastName: 'Reyes', firstName: 'Ana', middleName: '' }]

test('levels follow the DepEd mastery scale at the edges', () => {
  assert.equal(levelOf(100), 'Mastered'); assert.equal(levelOf(96), 'Mastered')
  assert.equal(levelOf(95.9), 'Closely approximating mastery'); assert.equal(levelOf(86), 'Closely approximating mastery')
  assert.equal(levelOf(85.5), 'Moving towards mastery'); assert.equal(levelOf(66), 'Moving towards mastery')
  assert.equal(levelOf(65), 'Low mastery'); assert.equal(levelOf(35), 'Low mastery')
  assert.equal(levelOf(34), 'Very low mastery'); assert.equal(levelOf(15), 'Very low mastery')
  assert.equal(levelOf(14), 'Absolutely no mastery'); assert.equal(levelOf(0), 'Absolutely no mastery'); assert.equal(levelOf(null), '')
})
test('spread has ten bars and 100 goes in the last one', () => {
  const b = histogram([0, 9, 10, 55, 90, 99, 100])
  assert.equal(b.length, 10); assert.equal(b[0].count, 2); assert.equal(b[1].count, 1); assert.equal(b[5].count, 1); assert.equal(b[9].count, 3)
  assert.equal(b[9].to, 100)
})
test('summary: MPS, median, SD, passing rate, level counts', () => {
  const s = summarize([90, 80, 70, 60], 75)
  assert.equal(s.n, 4); assert.equal(s.mps, 75); assert.equal(s.median, 75); assert.equal(s.sd, 12.91)
  assert.equal(s.high, 90); assert.equal(s.low, 60); assert.equal(s.passCount, 2); assert.equal(s.passRate, 50)
  assert.equal(s.level, 'Moving towards mastery')
  assert.deepEqual(s.levels.map((l) => l.count), [0, 1, 2, 1, 0, 0])
  const none = summarize([]); assert.equal(none.mps, null); assert.equal(none.passRate, null)
  assert.equal(summarize([50]).sd, null)
})
test('absent, excused and no-key papers are left out and counted; term filter works', () => {
  const tests = [mk('t1', 'c1', 'Math'), mk('t2', 'c1', 'Math', '2')]
  const scores = [rec('t1', 'l1', 8), rec('t1', 'l2', 6, { manual: true }), rec('t1', 'l3', null, { absent: 'absent', total: 0 }), rec('t1', 'l4', null, { absent: 'excused', total: 0 }), rec('t1', 'l5', null), rec('t2', 'l1', 10)]
  const all = collectPapers({ tests, classes, scores, learners })
  assert.equal(all.papers.length, 3); assert.deepEqual(all.left, { absent: 2, noKey: 1 })
  assert.equal(collectPapers({ tests, classes, scores, learners, term: '2' }).papers.length, 1)
  assert.equal(all.papers[0].pct, 80)
})
test('grouping pools papers by test, class, grade and subject', () => {
  const tests = [mk('t1', 'c1', 'Math'), mk('t2', 'c2', 'math'), mk('t3', 'c1', 'Science')]
  const scores = [rec('t1', 'l1', 8), rec('t1', 'l2', 6), rec('t2', 'l1', 10), rec('t3', 'l1', 4)]
  const { papers } = collectPapers({ tests, classes, scores, learners })
  assert.equal(groupPapers(papers, 'test').length, 3)
  const byClass = groupPapers(papers, 'class'); assert.deepEqual(byClass.map((g) => g.label), ['Grade 8 - Molave', 'Grade 9 - Yakal'])
  assert.equal(byClass[0].n, 3); assert.equal(byClass[0].mps, 60); assert.equal(byClass[0].tests, 2)
  assert.equal(groupPapers(papers, 'grade').length, 2)
  const bySubject = groupPapers(papers, 'subject'); assert.equal(bySubject.length, 2)
  assert.equal(bySubject.find((g) => g.label === 'Math').n, 3)
})
test('needs help lists the lowest papers under the passing mark', () => {
  const tests = [mk('t1', 'c1', 'Math')]
  const scores = [rec('t1', 'l1', 4), rec('t1', 'l2', 9)]
  const g = groupPapers(collectPapers({ tests, classes, scores, learners }).papers, 'test', 75)[0]
  const h = needsHelp(g, 75); assert.equal(h.length, 1); assert.equal(h[0].pct, 40); assert.match(h[0].name, /CRUZ|Cruz/i)
})
test('CSV and passing mark input', () => {
  const g = groupPapers(collectPapers({ tests: [mk('t1', 'c1', 'Math')], classes, scores: [rec('t1', 'l1', 8)], learners }).papers, 'test')
  const csv = mpsCsv(g, 'Test'); assert.ok(csv.startsWith('\uFEFF"Test","Papers","MPS %"')); assert.match(csv, /"80"/)
  assert.equal(cleanPass('80'), 80); assert.equal(cleanPass('0'), 75); assert.equal(cleanPass('abc'), 75); assert.equal(cleanPass('60,5'), 60.5)
})
