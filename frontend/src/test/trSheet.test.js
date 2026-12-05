import test from 'node:test'
import assert from 'node:assert/strict'
import { trSheet, masteryLevels, scoreBands, interpretation } from '../lib/trSheet.js'
import { emptyTest } from '../lib/tests.js'

const mk = (count = 10) => {
  const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
  t.parts = [{ id: 'p', type: 'mc', count, points: 1, choices: 4, tagStyle: 'letters' }]
  t.key = Array(count).fill('A')
  return t
}
const lr = (n) => Array.from({ length: n }, (_, i) => ({ id: `l${i + 1}`, lastName: `L${i + 1}`, firstName: 'X', middleName: '' }))
// a checked paper whose first `right` items are right
const paper = (t, learnerId, right) => {
  const answers = {}
  for (let n = 1; n <= t.parts[0].count; n++) answers[n] = { a: n <= right ? 'A' : 'B', st: 'ok', ok: n <= right }
  return { id: `sc_t1_${learnerId}`, testId: 't1', learnerId, score: right, total: t.parts[0].count, answers, pages: {} }
}
const typed = (learnerId, score, total = 10) => ({ id: `sc_t1_${learnerId}`, testId: 't1', learnerId, score, total, manual: true, answers: {}, absent: '' })

test('interpretation edges follow the template (above 74 / above 49)', () => {
  assert.equal(interpretation(75), 'MASTERED'); assert.equal(interpretation(74), 'NEARLY MASTERED')
  assert.equal(interpretation(50), 'NEARLY MASTERED'); assert.equal(interpretation(49), 'NOT MASTERED'); assert.equal(interpretation(null), '')
})

test('mastery level ranges for 50 items match the TR template', () => {
  const m = masteryLevels(50, {}, 0)
  assert.deepEqual(m.rows.map((r) => r.range), ['48 - 50', '43 - 47', '33 - 42', '18 - 32', '8 - 17', '3 - 7', '0 - 2'])
})

test('score bands add up to every learner (no gap at the middle score)', () => {
  const freq = { 50: 1, 38: 2, 37: 3, 25: 4, 24: 5, 0: 1 } // 24 sits in the gap of the TR.xlsx formulas
  const b = scoreBands(50, freq, 16)
  assert.equal(b.reduce((n, x) => n + x.count, 0), 16)
  assert.equal(b.find((x) => x.id === 'high').count, 3) // 38-50
  assert.equal(b.find((x) => x.id === 'mid').count, 7) // 25-37
  assert.equal(b.find((x) => x.id === 'low').count, 6) // 0-24
})

test('checked papers: frequency, score, correct responses and the balance check', () => {
  const t = mk(10), L = lr(4)
  const recs = [paper(t, 'l1', 10), paper(t, 'l2', 6), paper(t, 'l3', 6), paper(t, 'l4', 2)]
  const s = trSheet({ test: t, learners: L, records: recs })
  assert.equal(s.hp, 10); assert.equal(s.cases, 4)
  const row = (n) => s.ladder.find((r) => r.score === n)
  assert.equal(row(6).f, 2); assert.equal(row(6).d, 12); assert.equal(row(10).f, 1)
  assert.equal(s.ladder.length, 11); assert.equal(s.ladder[0].score, 10); assert.equal(s.ladder.at(-1).score, 0)
  // item 1 right for all 4, item 3 right for 3, item 7 right for 1 (only the 10-scorer)
  assert.equal(row(1).e, 4); assert.equal(row(3).e, 3); assert.equal(row(7).e, 1)
  assert.equal(row(1).pct, 100); assert.equal(row(1).text, 'MASTERED'); assert.equal(row(7).text, 'NOT MASTERED')
  assert.equal(s.totals.d, 24); assert.equal(s.totals.e, 24); assert.equal(s.balanced, true)
  assert.equal(s.stats.mean, 6); assert.equal(s.stats.mps, 60); assert.equal(s.stats.highest, 10); assert.equal(s.stats.lowest, 2)
  assert.equal(s.stats.tabulatedMean, 80); assert.equal(s.stats.sqrtMean, 2.45)
})

test('absent, excused and no score are not cases', () => {
  const t = mk(10), L = lr(4)
  const recs = [paper(t, 'l1', 8), { id: 'sc_t1_l2', testId: 't1', learnerId: 'l2', absent: 'absent', score: null, total: 0, answers: {} }, { id: 'sc_t1_l3', testId: 't1', learnerId: 'l3', absent: 'excused', score: null, total: 0, answers: {} }]
  const s = trSheet({ test: t, learners: L, records: recs })
  assert.equal(s.cases, 1); assert.equal(s.absent, 2); assert.equal(s.noScore, 1)
})

test('a typed score counts in the frequency but leaves correct responses empty, with a note', () => {
  const t = mk(10), L = lr(2)
  const s = trSheet({ test: t, learners: L, records: [paper(t, 'l1', 7), typed('l2', 5)] })
  assert.equal(s.cases, 2); assert.equal(s.eReady, false); assert.equal(s.totals.e, null); assert.equal(s.balanced, null)
  assert.ok(s.ladder.every((r) => r.e === null)); assert.ok(s.notes.some((n) => /typed score/.test(n)))
  assert.equal(s.ladder.find((r) => r.score === 5).f, 1)
})

test('void and bonus items keep the balance', () => {
  const t = mk(10), L = lr(3)
  t.special = { 4: 'void', 5: 'bonus' }
  // void 4 is not counted; bonus 5 gives everyone the point. Score = right answers among counted items + bonus.
  const mkp = (id, rightItems) => {
    const answers = {}; let score = 0
    for (let n = 1; n <= 10; n++) { const ok = rightItems.includes(n); answers[n] = { a: ok ? 'A' : 'B', st: 'ok', ok }; if (n !== 4 && (ok || n === 5)) score++ }
    return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, score, total: 9, answers, pages: {} }
  }
  const s = trSheet({ test: t, learners: L, records: [mkp('l1', [1, 2, 3]), mkp('l2', [1, 2]), mkp('l3', [1])] })
  assert.equal(s.hp, 9); assert.equal(s.cases, 3); assert.equal(s.balanced, true)
  assert.equal(s.ladder.find((r) => r.score === 5).e, 3) // bonus: everyone
  assert.equal(s.ladder.find((r) => r.score === 4).e, null) // void: no row value
})

test('no scores at all gives an empty sheet, not an error', () => {
  const s = trSheet({ test: mk(10), learners: lr(3), records: [] })
  assert.equal(s.cases, 0); assert.equal(s.stats.mean, null); assert.equal(s.stats.mps, null); assert.equal(s.balanced, null)
})

test('exportable only for a whole-number test of 60 points or less', () => {
  assert.equal(trSheet({ test: mk(10), learners: lr(1), records: [] }).exportable, true)
  assert.equal(trSheet({ test: mk(70), learners: lr(1), records: [] }).exportable, false)
})

// ---- S2: competency analysis ----
const withComps = (t, comps) => { t.competencies = comps.map((c, i) => ({ id: `c${i}`, name: c.name, code: c.code || '', level: '', items: c.items })); return t }

test('competency rows: items, total score, mean, MPS, variance, SD', () => {
  const t = withComps(mk(10), [{ name: 'Adds fractions', code: 'M7-1', items: '1-3' }, { name: 'Solves word problems', items: '7, 8' }])
  const recs = [paper(t, 'l1', 10), paper(t, 'l2', 6), paper(t, 'l3', 6), paper(t, 'l4', 2)]
  const s = trSheet({ test: t, learners: lr(4), records: recs })
  const [a, b] = s.competencies.rows.sort((x, y) => x.name.localeCompare(y.name)).sort((x, y) => (x.code ? -1 : 1))
  // items 1,2 right for 4; item 3 right for 3 => counts 4,4,3
  assert.equal(a.totalItems, 3); assert.equal(a.totalScore, 11); assert.equal(a.mean, 3.67); assert.equal(a.meanPct, 91.67)
  assert.equal(a.variance, 0.22); assert.equal(a.sd, 0.47); assert.equal(a.tone, 'good'); assert.equal(a.placement, '1-3')
  // items 7, 8 right only for the 10-scorer => counts 1,1
  assert.equal(b.totalScore, 2); assert.equal(b.meanPct, 25); assert.equal(b.variance, 0); assert.equal(b.tone, 'weak')
  assert.equal(s.competencies.strongest.name, 'Adds fractions'); assert.equal(s.competencies.weakest.name, 'Solves word problems')
  assert.match(s.competencies.conclusion, /least mastered competency is Solves word problems/)
})

test('competency analysis is not ready for typed scores, with a plain message', () => {
  const t = withComps(mk(10), [{ name: 'Adds fractions', items: '1-3' }])
  const s = trSheet({ test: t, learners: lr(2), records: [typed('l1', 7), typed('l2', 5)] })
  assert.equal(s.competencies.ready, false); assert.equal(s.competencies.rows.length, 0)
  assert.match(s.competencies.conclusion, /not available yet/)
})

test('void items are left out of a competency; one without item numbers is noted', () => {
  const t = withComps(mk(10), [{ name: 'A', items: '3-5' }, { name: 'B', items: '' }]); t.special = { 4: 'void' }
  const mkp = (id, right) => { const answers = {}; let score = 0; for (let n = 1; n <= 10; n++) { const ok = right.includes(n); answers[n] = { a: ok ? 'A' : 'B', st: 'ok', ok }; if (n !== 4 && ok) score++ } return { id: `sc_t1_${id}`, testId: 't1', learnerId: id, score, total: 9, answers, pages: {} } }
  const s = trSheet({ test: t, learners: lr(2), records: [mkp('l1', [3, 4, 5]), mkp('l2', [3])] })
  const a = s.competencies.rows[0]
  assert.equal(a.totalItems, 2); assert.equal(a.placement, '3, 5'); assert.equal(a.totalScore, 3)
  assert.ok(s.notes.some((n) => /no item numbers/.test(n)))
})
