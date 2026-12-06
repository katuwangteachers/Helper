import test from 'node:test'
import assert from 'node:assert/strict'
import { GSKINS, GSKIN_TEXTS, cleanGskin, effectiveGskin, groupGrid, groupHue, inPool, roundCount, roundMs, sampleGroups, showGroups, slotState, staggerMs } from '../group/groupSkins.js'
import { FIL } from '../../lib/lang.js'

test('group skins: Instant first, unknown falls back, no motion gives Instant', () => {
  assert.deepEqual(GSKINS.map((s) => s.id), ['instant', 'deal', 'pool', 'fireworks'])
  assert.equal(cleanGskin('x'), 'instant'); assert.equal(cleanGskin('pool'), 'pool')
  for (const s of GSKINS) assert.equal(effectiveGskin(s.id, true), 'instant')
})
test('the show shape: named groups, unique keys, rounds = biggest group', () => {
  const g = showGroups([['a', 'a'], ['b']], 'Team')
  assert.deepEqual(g.map((x) => x.name), ['Team 1', 'Team 2'])
  assert.equal(new Set(g.flatMap((x) => x.members.map((m) => m.lrn))).size, 3)
  assert.equal(roundCount(g), 2); assert.equal(roundCount([]), 0)
})
test('slots, pool and timing follow the rounds', () => {
  assert.deepEqual([slotState(0, 1), slotState(1, 1), slotState(2, 1)], ['done', 'fly', 'wait'])
  assert.equal(inPool(2, 1), true); assert.equal(inPool(1, 1), false)
  assert.ok(roundMs(3, 2) < roundMs(3, 1)); assert.ok(staggerMs(100) <= 640)
  assert.deepEqual(groupGrid(1), [1, 1]); assert.deepEqual(groupGrid(8), [4, 2])
})
test('group colours repeat and odd input is safe', () => { assert.equal(groupHue(1), groupHue(9)); assert.equal(groupHue('x'), groupHue(1)) })
test('the preview sample has at most 6 groups of 4, from the names', () => {
  const s = sampleGroups(['Ana', 'Ben'], [9, 9, 9, 9, 9, 9, 9, 3]); assert.equal(s.length, 6); assert.ok(s.every((g) => g.length === 4 && g.every((n) => ['Ana', 'Ben'].includes(n))))
  assert.equal(sampleGroups([], [2])[0].length, 2)
})
test('every group skin text has a Filipino line', () => { for (const t of GSKIN_TEXTS) assert.ok(Object.hasOwn(FIL, t) && FIL[t], t) })
