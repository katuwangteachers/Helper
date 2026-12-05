import test from 'node:test'
import assert from 'node:assert/strict'
import { fixAnswer, tagsOf, reviewed } from '../lib/sheetFix.js'
import { emptyTest } from '../lib/tests.js'
const t = emptyTest('c1', '2026-2027', '1'); t.id = 't1'
t.parts = [{ id: 'p', type: 'mc', count: 3, points: 1, choices: 4, tagStyle: 'letters' }]; t.key = ['A', 'B', 'C']
const rec = { id: 's', set: '', score: 1, total: 3, pages: { 1: { score: 1, total: 3 } }, answers: { 1: { a: 'A', st: 'ok', ok: true }, 2: { a: 'C', st: 'ok', ok: false }, 3: { a: 'CD', st: 'double', ok: false } } }
test('fixing a wrong item to the key raises the score and marks it fixed', () => {
  const n = fixAnswer(t, rec, 2, 'B'); assert.equal(n.score, 2); assert.equal(n.answers[2].fx, true); assert.equal(n.answers[2].ok, true); assert.equal(n.pages[1].score, 2)
})
test('picking one of two bubbles, or clearing an answer', () => {
  assert.equal(fixAnswer(t, rec, 3, 'C').score, 2)
  assert.equal(fixAnswer(t, rec, 1, '').score, 0)
})
test('the same answer again still saves the record (no score change)', () => { assert.equal(fixAnswer(t, rec, 1, 'A').answers[1].fx, true) })
test('letters come from the picture, else the part', () => {
  assert.deepEqual(tagsOf(t, 1, [{ b: [[1, 'A'], [1, 'B'], [2, 'A']] }]), ['A', 'B']); assert.deepEqual(tagsOf(t, 1), ['A', 'B', 'C', 'D'])
})

test('fixing an item, or pressing "I checked it", clears Needs a look and keeps the score', () => {
  const r = { ...rec, status: 'check', pages: { 1: { ...rec.pages[1], look: true } } }
  const f = fixAnswer(t, r, 2, 'B'); assert.equal(f.status, 'ok'); assert.equal(f.pages[1].look, false); assert.equal(f.score, 2)
  const v = reviewed(r); assert.equal(v.status, 'ok'); assert.equal(v.pages[1].look, false); assert.equal(v.score, r.score)
})
