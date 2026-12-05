import test from 'node:test'
import assert from 'node:assert/strict'
import { analyseItems, difficultyLabel, discriminationLabel, countsText, itemsCsv } from '../lib/itemAnalysis.js'
import { emptyTest } from '../lib/tests.js'

const mk = (key, count = key.length, extra = {}) => {
  const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' })
  t.id = 't1'; t.parts = [{ id: 'p1', type: 'mc', count, points: 1, choices: 4, tagStyle: 'letters' }]; t.key = key
  return Object.assign(t, extra)
}
// one saved record from a string like 'ABCD' (use '-' blank, 'x' double); score = number right
const rec = (id, str, key, extra = {}) => {
  const answers = {}; let score = 0
  ;[...str].forEach((c, i) => {
    const n = i + 1
    if (c === '-') answers[n] = { a: '', st: 'blank', ok: false }
    else if (c === 'x') answers[n] = { a: 'AB', st: 'double', ok: false }
    else { const ok = c === key[i]; if (ok) score++; answers[n] = { a: c, st: 'ok', ok } }
  })
  return { id, score, total: key.length, set: '', answers, pages: { 1: {} }, ...extra }
}

test('labels follow the DepEd bands', () => {
  assert.equal(difficultyLabel(0.2), 'Very difficult'); assert.equal(difficultyLabel(0.5), 'Average'); assert.equal(difficultyLabel(0.9), 'Very easy')
  assert.equal(discriminationLabel(0.4), 'Very good'); assert.equal(discriminationLabel(0.25), 'Fair'); assert.equal(discriminationLabel(-0.1), 'Negative')
})

test('difficulty, discrimination and verdicts', () => {
  const key = 'ABCD'
  // 10 learners. Item 1: only the strong half is right (D high). Item 2: everyone right. Item 3: weak learners better (negative). Item 4: random.
  const strong = ['ABxD', 'ABAD', 'ABDD', 'ABBD', 'ABCD'].map((s, i) => rec(`s${i}`, s.replace('x', 'D'), key))
  const weak = ['BBCA', 'CBCA', 'DBCB', 'BBCC', 'CBCB'].map((s, i) => rec(`w${i}`, s, key))
  const res = analyseItems(mk([...key]), [...strong, ...weak])
  assert.equal(res.papers, 10); assert.equal(res.k, 3)
  const [i1, i2, i3] = res.items
  assert.equal(i1.p, 0.5); assert.equal(i1.D, 1); assert.equal(i1.verdict, 'Keep')
  assert.equal(i2.p, 1); assert.equal(i2.D, 0); assert.equal(i2.verdict, 'Discard')
  assert.equal(i3.p, 0.6); assert.ok(i3.D < 0); assert.equal(i3.verdict, 'Discard'); assert.ok(i3.notes.some((n) => /Check the key/.test(n)))
  assert.ok(res.summary.keep >= 1)
})

test('too few papers: p is shown, no verdict; typed and no-key records are left out', () => {
  const key = 'ABCD'
  const recs = [rec('a', 'ABCD', key), rec('b', 'ABCA', key), { id: 'm', manual: true, score: 3, answers: {} }, { ...rec('n', 'ABCD', key), score: null }]
  const res = analyseItems(mk([...key]), recs)
  assert.equal(res.papers, 2); assert.equal(res.enough, false)
  assert.equal(res.items[0].p, 1); assert.equal(res.items[0].D, null); assert.equal(res.items[0].verdict, '')
  assert.equal(res.skipped.typed, 1); assert.equal(res.skipped.noKey, 1)
})

test('bonus and void items are not analysed; blank and double are counted apart', () => {
  const key = 'ABCD'
  const recs = Array.from({ length: 6 }, (_, i) => rec(`r${i}`, i < 2 ? 'A-xD' : 'ABCD', key))
  const res = analyseItems(mk([...key], 4, { special: { 1: 'void', 4: 'bonus' } }), recs)
  assert.equal(res.items[0].verdict, ''); assert.equal(res.items[3].verdict, '')
  assert.equal(res.items[1].blank, 2); assert.equal(res.items[2].double, 2)
  assert.ok(countsText(res.items[1]).includes('B* 4'))
})

test('a Set B paper is mapped back to Set A order', () => {
  const t = mk([...'ABCD'], 4, { sets: 2, setOrders: { B: { p1: [3, 2, 1, 0] } } })
  // Set B item 1 = Set A item 4; this learner answered D there (right), others in Set A
  const recs = [rec('b0', 'DCBA', 'DCBA', { set: 'B' }), ...Array.from({ length: 5 }, (_, i) => rec(`a${i}`, 'ABCD', 'ABCD'))]
  const res = analyseItems(t, recs)
  assert.equal(res.papers, 6); assert.equal(res.items[3].p, 1)
})

test('flags an unused distractor and a wrong-key look; CSV text', () => {
  const key = 'A'
  const recs = [...Array.from({ length: 3 }, (_, i) => rec(`g${i}`, 'B', key)), ...Array.from({ length: 3 }, (_, i) => rec(`h${i}`, 'A', key))]
  const res = analyseItems(mk([...key]), recs)
  const it = res.items[0]
  assert.ok(it.notes.some((n) => /Nobody chose/.test(n)))
  assert.ok(itemsCsv(res, 'T').includes('"Item","Key"'))
})
