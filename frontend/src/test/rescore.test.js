import test from 'node:test'
import assert from 'node:assert/strict'
import { rescoreAnswers, rescoreRecord } from '../lib/rescore.js'
import { emptyTest } from '../lib/tests.js'

const mk = (key, special = {}) => {
  const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' })
  t.parts = [{ id: 'p1', type: 'mc', count: 4, points: 2, choices: 4, tagStyle: 'letters' }]
  t.key = key; t.special = special
  return t
}
const rec = (answers, extra = {}) => ({ id: 'sc_t_l', set: '', score: null, total: 8, pages: { 1: { score: null, total: 8, file: 'a.jpg' } }, answers, ...extra })
const A = { 1: { a: 'A', st: 'ok' }, 2: { a: 'B', st: 'light' }, 3: { a: 'AB', st: 'double' }, 4: { a: '', st: 'blank' } }

test('a key added later scores the saved answers', () => {
  const r = rescoreAnswers(mk(['A', 'B', 'C', 'D']), rec(A))
  assert.equal(r.haveKey, true); assert.equal(r.score, 4); assert.equal(r.total, 8)
})
test('a changed key changes the score; same key gives null (nothing to save)', () => {
  const t = mk(['A', 'C', 'C', 'D'])
  const saved = rescoreRecord(t, rec(A))
  assert.equal(saved.score, 2); assert.equal(saved.pages[1].score, 2); assert.equal(saved.pages[1].file, 'a.jpg')
  assert.equal(rescoreRecord(t, saved), null)
})
test('bonus gives everyone the points, void is not counted, fixed answers count', () => {
  const t = mk(['A', 'B', 'C', 'D'], { 4: 'bonus', 1: 'void' })
  const r = rescoreAnswers(t, rec({ ...A, 3: { a: 'C', st: 'ok', fx: true } }))
  assert.equal(r.score, 6); assert.equal(r.total, 6) // items 2,3 right + bonus 4; item 1 void
})
test('no key gives an empty score; a page not saved yet is left out', () => {
  assert.equal(rescoreAnswers(mk(['', '', '', '']), rec(A)).score, null)
  const t = mk(['A', 'B', 'C', 'D'])
  const r = rescoreAnswers(t, rec(A), (n) => (n <= 2 ? 1 : 2))
  assert.equal(r.total, 4); assert.equal(r.score, 4)
})

test('typed scores and absent marks are never re-scored', () => {
  const t = mk(['A', 'B', 'C', 'D'])
  assert.equal(rescoreRecord(t, { id: 'x', manual: true, score: 7, total: 8, pages: {}, answers: {} }), null)
  assert.equal(rescoreRecord(t, { id: 'y', manual: true, absent: 'absent', score: null, total: 0, pages: {}, answers: {} }), null)
})
