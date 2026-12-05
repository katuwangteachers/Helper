import test from 'node:test'
import assert from 'node:assert/strict'
import { keyFromRows } from '../lib/keySheet.js'
import { emptyTest } from '../lib/tests.js'

const mk = () => {
  const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' })
  t.parts = [{ id: 'p1', type: 'mc', count: 4, points: 1, choices: 4, tagStyle: 'letters' }]
  t.key = ['A', '', 'C', '']
  return t
}
const row = (n, status, answer, special = '') => ({ n, status, answer, special })

test('clear marks fill the key; blanks, doubles and void keep what was there', () => {
  const r = keyFromRows(mk(), '', [row(1, 'ok', 'A'), row(2, 'light', 'B'), row(3, 'double', ''), row(4, 'blank', '')])
  assert.deepEqual(r.key, ['A', 'B', 'C', ''])
  assert.equal(r.read, 2); assert.equal(r.same, 1)
  assert.deepEqual(r.changed, [{ n: 2, from: '', to: 'B' }])
  assert.deepEqual(r.notRead, [3, 4])
})
test('a different answer is listed as changed', () => {
  const r = keyFromRows(mk(), '', [row(1, 'ok', 'D')])
  assert.deepEqual(r.changed, [{ n: 1, from: 'A', to: 'D' }]); assert.equal(r.key[0], 'D')
})
test('a void item is skipped; a letter that is not a bubble is not used', () => {
  const t = mk(); t.parts[0].choices = 2
  const r = keyFromRows(t, '', [row(1, 'ok', 'B', 'void'), row(2, 'ok', 'D')])
  assert.equal(r.read, 0); assert.deepEqual(r.notRead, [2])
})
test('a Set B key sheet is written back in Set A order', () => {
  const t = mk(); t.sets = 2; t.setOrders = { B: { p1: [3, 2, 1, 0] } }
  const r = keyFromRows(t, 'B', [row(1, 'ok', 'D')])
  assert.equal(r.key[3], 'D'); assert.deepEqual(r.changed, [{ n: 4, from: '', to: 'D' }])
})
test('a set with no shuffle gives a plain message', () => {
  const t = mk(); t.sets = 2
  assert.ok(keyFromRows(t, 'B', [row(1, 'ok', 'A')]).error)
})
