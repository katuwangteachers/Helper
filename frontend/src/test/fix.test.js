import test from 'node:test'
import assert from 'node:assert/strict'
import { applyFixes, readItems, scoreItems } from '../lib/read.js'
import { nearestBubble } from '../lib/fix.js'
import { makeScore } from '../lib/scores.js'
import { emptyTest } from '../lib/tests.js'

const reads = (n, fills) => Object.entries(fills).map(([tag, fill]) => ({ n, tag, fill }))
const mk = () => {
  const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' })
  t.parts = [{ id: 'p1', type: 'mc', count: 3, points: 1, choices: 4, tagStyle: 'letters' }]
  t.key = ['A', 'B', 'C']
  return t
}

test('a fix makes a double or blank item a clear answer', () => {
  const items = [...readItems(reads(1, { A: 0.8, B: 0.8, C: 0, D: 0 })), ...readItems(reads(2, { A: 0, B: 0, C: 0, D: 0 }))]
  assert.equal(items[0].status, 'double'); assert.equal(items[1].status, 'blank')
  const fixed = applyFixes(items, { 1: 'A', 2: 'B' })
  assert.deepEqual(fixed.map((i) => [i.status, i.answer, i.fixed]), [['ok', 'A', true], ['ok', 'B', true]])
  assert.equal(items[0].status, 'double') // the original is not changed
})

test('a fix with no answer makes the item blank; items without a fix stay as read', () => {
  const items = readItems(reads(1, { A: 0.8, B: 0, C: 0, D: 0 }))
  assert.equal(applyFixes(items, { 1: '' })[0].status, 'blank')
  assert.equal(applyFixes(items, { 2: 'B' })[0].answer, 'A')
})

test('fixed items are scored and saved with a fixed mark', () => {
  const t = mk()
  const items = applyFixes([...readItems(reads(1, { A: 0.8, B: 0.8, C: 0, D: 0 })), ...readItems(reads(2, { A: 0, B: 0.9, C: 0, D: 0 })), ...readItems(reads(3, { A: 0, B: 0, C: 0, D: 0 }))], { 1: 'A', 3: 'C' })
  const r = scoreItems(t, '', items)
  assert.equal(r.score, 3); assert.equal(r.doubles, 0); assert.equal(r.blank, 0)
  const rec = makeScore({ test: t, learner: { id: 'lrn_x', classId: 'c1' }, read: { ...r, match: 1, flags: [] } })
  assert.equal(rec.answers[1].fx, true); assert.equal(rec.answers[2].fx, undefined)
  assert.equal(rec.status, 'ok')
})

test('tap finds the nearest bubble only when close', () => {
  const bs = [{ n: 1, tag: 'A', x: 20, y: 30, r: 2 }, { n: 1, tag: 'B', x: 26, y: 30, r: 2 }]
  assert.equal(nearestBubble(bs, 25, 30.5).tag, 'B')
  assert.equal(nearestBubble(bs, 23, 40), null)
})
