import test from 'node:test'
import assert from 'node:assert/strict'
import { picRecord, picId, isPic, itemRows, tally, ringsOf, fitUrl, sheetRecords, bubblesOf, scoreMark } from '../lib/sheetPics.js'
import { emptyTest } from '../lib/tests.js'

const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
t.parts = [{ id: 'p', type: 'mc', count: 4, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = ['A', 'B', 'C', 'D']
const bubbles = []
for (let n = 1; n <= 4; n++) ['A', 'B', 'C', 'D'].forEach((tag, i) => bubbles.push({ n, tag, x: 20 + i * 8, y: 30 + n * 10, r: 2.1 }))
const rec = { id: 'sc_t1_l1', testId: 't1', learnerId: 'l1', set: '', score: 1, total: 4, answers: {
  1: { a: 'A', st: 'ok', ok: true }, 2: { a: 'C', st: 'ok', ok: false }, 3: { a: 'CD', st: 'double', ok: false }, 4: { a: '', st: 'blank', ok: false } } }
const pic = picRecord({ test: t, learner: { id: 'l1' }, page: 1, bubbles, shift: [0.5, -0.25], img: 'data:image/jpeg;base64,AAAA', w: 840, h: 1188 })

test('a picture row has its own id and is told apart from an imported sheet', () => {
  assert.equal(pic.id, picId('t1', 'l1', 1)); assert.equal(isPic(pic), true); assert.equal(isPic({ id: 'sheet_t1' }), false)
  assert.ok(pic.id.length <= 100 && /^[A-Za-z0-9_-]+$/.test(pic.id))
  assert.equal(bubblesOf(pic).length, 16)
})
test('items are right, wrong, two bubbles or blank by the key; the counts follow', () => {
  const rows = itemRows(t, rec)
  assert.deepEqual(rows.map((r) => r.state), ['good', 'bad', 'warn', 'blank'])
  assert.deepEqual(tally(rows), { right: 1, wrong: 1, none: 2 })
})
test('rings: right green, wrong red with the key dashed, two bubbles orange, blank none; shift is added', () => {
  const g = ringsOf(pic, rec, t)
  assert.deepEqual(g.map((x) => x.kind), ['right', 'wrong', 'answer', 'double', 'double'])
  assert.equal(g[0].x, 20 + 0.5); assert.equal(g[0].y, 40 - 0.25)
})
test('a fix by the teacher gets a purple ring, and a re-scored key changes the colour', () => {
  const fixed = { ...rec, answers: { ...rec.answers, 2: { a: 'B', st: 'ok', ok: true, fx: true } } }
  assert.ok(ringsOf(pic, fixed, t).some((x) => x.kind === 'fixed'))
  const t2 = { ...t, key: ['B', 'B', 'C', 'D'] } // key of item 1 changed after checking: A is now wrong
  assert.equal(ringsOf(pic, rec, t2)[0].kind, 'wrong')
})
test('the picture is saved at the best quality that fits', () => {
  const sizes = { 0.62: 500000, 0.5: 430000, 0.4: 300000, 0.3: 100000 }
  assert.equal(fitUrl((q) => 'x'.repeat(sizes[q])).length, 300000)
  assert.equal(fitUrl(() => 'x'.repeat(900000)).length, 900000) // none fits: the smallest is tried anyway (the server then says so)
})
test('typed scores have no sheet to review', () => {
  assert.deepEqual(sheetRecords([rec, { id: 'm', manual: true, answers: {} }, { id: 'n' }]).map((r) => r.id), ['sc_t1_l1'])
})

test('the score is written under the last bubbles when there is room, else in the top corner; no key shows a dash', () => {
  const m = scoreMark(pic, rec)
  assert.equal(m.text, '1 / 4'); assert.ok(m.y > 70 && m.y < 1188 / 4); assert.equal(m.x, 840 / 4 - 10)
  const tall = { ...pic, h: 4 * (74 + 14) } // no room below the bubbles
  assert.equal(scoreMark(tall, rec).y, 7)
  assert.equal(scoreMark(pic, { ...rec, score: null }).text, '– / 4')
  assert.equal(scoreMark(pic, { ...rec, pages: { 1: { score: 3, total: 4 } } }).text, '3 / 4')
})
