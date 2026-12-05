import test from 'node:test'
import assert from 'node:assert/strict'
import { reliability, reliabilityLabel } from '../lib/reliability.js'
import { trendOf, compareSections, collectPapers } from '../lib/mps.js'
import { emptyTest } from '../lib/tests.js'

const mk = (id, classId, subject, term, count = 4) => {
  const t = emptyTest(classId, '2026-2027', term); t.id = id; t.subject = subject
  t.parts = [{ id: 'p', type: 'mc', count, points: 1, choices: 4, tagStyle: 'letters' }]; t.key = Array(count).fill('A'); return t
}
const rec = (t, id, str) => ({ id: `${t.id}_${id}`, testId: t.id, learnerId: id, score: [...str].filter((c) => c === 'A').length, total: str.length, set: '',
  answers: Object.fromEntries([...str].map((ch, i) => [i + 1, { a: ch, st: 'ok', ok: ch === 'A' }])) })

test('KR-20 on a hand-worked example', () => {
  const t = mk('t1', 'c1', 'Math', '1')
  // 6 learners, 4 items. Totals 4,3,3,2,1,0 -> mean 2.1667, population variance 1.8056
  const strs = ['AAAA', 'AAAB', 'AABA', 'ABAB', 'BBBA', 'BBBB']
  const r = reliability(t, strs.map((s, i) => rec(t, `l${i}`, s)))
  // p = [4/6, 3/6, 3/6, 3/6]... items: item1 right in l0-l3 (4), item2 l0,l1,l2? computed below
  const p = [0, 1, 2, 3].map((i) => strs.filter((s) => s[i] === 'A').length / 6)
  const pq = p.reduce((a, x) => a + x * (1 - x), 0)
  const totals = strs.map((s) => [...s].filter((c) => c === 'A').length), m = totals.reduce((a, x) => a + x, 0) / 6
  const v = totals.reduce((a, x) => a + (x - m) ** 2, 0) / 6
  assert.equal(r.value, Math.round((4 / 3) * (1 - pq / v) * 100) / 100); assert.equal(r.papers, 6); assert.equal(r.items, 4)
  assert.ok(r.label)
})
test('KR-20 says why it cannot be worked out', () => {
  const t = mk('t1', 'c1', 'Math', '1')
  assert.match(reliability(t, [rec(t, 'a', 'AAAA')]).reason, /at least 6/)
  assert.match(reliability(t, Array.from({ length: 6 }, (_, i) => rec(t, `l${i}`, 'AABB'))).reason, /same score/)
  const one = mk('t2', 'c1', 'Math', '1', 1); assert.match(reliability(one, []).reason, /at least 2 items/)
})
test('void and bonus items are not in KR-20; labels', () => {
  const t = mk('t1', 'c1', 'Math', '1'); t.special = { 1: 'void', 2: 'bonus' }
  const r = reliability(t, ['AAAA', 'BBAA', 'BBBA', 'BBBB', 'AAAB', 'BBAB'].map((s, i) => rec(t, `l${i}`, s)))
  assert.equal(r.items, 2)
  assert.equal(reliabilityLabel(0.91), 'Excellent'); assert.equal(reliabilityLabel(0.8), 'Good'); assert.equal(reliabilityLabel(0.7), 'Acceptable'); assert.equal(reliabilityLabel(0.6), 'Questionable'); assert.equal(reliabilityLabel(0.5), 'Poor'); assert.equal(reliabilityLabel(0.2), 'Unacceptable')
})
test('trend across tests of a class with change, and per term', () => {
  const classes = [{ id: 'c1', grade: '8', section: 'A' }, { id: 'c2', grade: '8', section: 'B' }]
  const t1 = mk('tst_1', 'c1', 'Math', '1'), t2 = mk('tst_2', 'c1', 'Math', '1'), t3 = mk('tst_3', 'c1', 'Math', '2'), t4 = mk('tst_4', 'c2', 'math', '1'), t5 = mk('tst_5', 'c2', 'Science', '1')
  const scores = [rec(t1, 'a', 'AABB'), rec(t2, 'a', 'AAAB'), rec(t3, 'a', 'AAAA'), rec(t4, 'b', 'AAAA'), rec(t5, 'b', 'BBBB')]
  const { papers } = collectPapers({ tests: [t1, t2, t3, t4, t5], classes, scores })
  const tr = trendOf(papers, 'c1')
  assert.deepEqual(tr.tests.map((x) => [x.mps, x.delta]), [[50, null], [75, 25], [100, 25]])
  assert.deepEqual(tr.terms.map((x) => [x.term, x.mps]), [['1', 62.5], ['2', 100]])
  const cmp = compareSections(papers, 'Math', '1'); assert.deepEqual(cmp.map((g) => [g.label, g.mps]), [['Grade 8 - B', 100], ['Grade 8 - A', 62.5]])
  assert.equal(compareSections(papers, 'Science').length, 1)
})
