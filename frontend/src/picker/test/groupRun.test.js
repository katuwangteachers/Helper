import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanBy, cleanValue, dealSummary, dealtSoFar, markerForRound, tapItem } from '../group/groupRun.js'
import { dealGroups, groupLabel } from '../group/groupTools.js'
import { allKeys } from '../dong/dongLines.js'
import { seeded } from '../pick/draw.js'
import { FIL } from '../../lib/lang.js'

test('setup is cleaned: unknown way is size, numbers kept in range', () => {
  assert.equal(cleanBy('x'), 'size'); assert.equal(cleanBy('count'), 'count')
  assert.equal(cleanValue('size', 0), 1); assert.equal(cleanValue('count', 999), 50); assert.equal(cleanValue('size', '7'), 7); assert.equal(cleanValue('size', 'abc'), 1)
})
test('the deal shows round by round: first r items of every group', () => {
  const g = [['a', 'b', 'c'], ['d', 'e']]
  assert.deepEqual(dealtSoFar(g, 0), [[], []]); assert.deepEqual(dealtSoFar(g, 1), [['a'], ['d']]); assert.deepEqual(dealtSoFar(g, 9), g); assert.deepEqual(dealtSoFar(null, 2), [])
})
test('summary: even and uneven sizes, and nothing', () => {
  assert.deepEqual(dealSummary([5, 5, 5]), { n: 3, size: 5, small: 5, even: true })
  assert.deepEqual(dealSummary([4, 3]), { n: 2, size: 4, small: 3, even: false })
  assert.equal(dealSummary([]).n, 0)
})
test('the marker follows the round', () => { assert.equal(markerForRound(0, 4), 0); assert.equal(markerForRound(2, 4), 180); assert.equal(markerForRound(9, 4), 360); assert.equal(markerForRound(1, 0), 0) })
test('tap: select, un-select, swap; the old board is not changed', () => {
  const g = [['a', 'b'], ['c', 'd']]
  let r = tapItem(g, null, { g: 0, i: 1 }); assert.deepEqual(r.sel, { g: 0, i: 1 }); assert.equal(r.swapped, false)
  assert.equal(tapItem(g, r.sel, { g: 0, i: 1 }).sel, null)
  const s = tapItem(g, r.sel, { g: 1, i: 0 }); assert.equal(s.swapped, true); assert.equal(s.sel, null)
  assert.deepEqual(s.groups, [['a', 'c'], ['b', 'd']]); assert.deepEqual(g, [['a', 'b'], ['c', 'd']])
})
test('a full deal keeps every item once and the word is used', () => {
  const items = Array.from({ length: 11 }, (_, i) => ({ id: `i${i}`, text: `n${i}`, on: true }))
  const r = dealGroups(items, 'size', 4, seeded(3)); assert.deepEqual(r.groups.map((g) => g.length).sort(), [5, 6])
  assert.equal(new Set(r.groups.flat()).size, 11); assert.equal(groupLabel('Team', 1), 'Team 2')
})
test('every Make groups text has a Filipino line', () => {
  const need = ['By size', 'By number', 'How to split', 'Items per group', 'Number of groups', 'Group name', 'Team', 'Table', 'Groups', 'Deal groups', 'Deal again', 'Clear groups', 'Tap an item, then another to swap.', 'Press Deal groups to split the list.', 'One group of {size}', '{n} groups of {size}', '{n} groups of {small} or {size}', 'Group size must be at least 1.', 'Need at least 1 group.', ...allKeys()]
  for (const k of need) assert.ok(Object.hasOwn(FIL, k) && FIL[k], k)
})
