import test from 'node:test'
import assert from 'node:assert/strict'
import { makeItems, toggleItem } from '../lists/items.js'
import { MAX_GROUPS, dealGroups, dealSeeded, groupLabel, groupWord, planGroups, shuffle, swapItems } from '../group/groupTools.js'
import { seeded } from '../pick/draw.js'

const mk = (n) => makeItems(Array.from({ length: n }, (_, i) => `n${i + 1}`)).items

test('planGroups by size: 25 by 5 is 5 of 5; leftovers are spread', () => {
  assert.deepEqual(planGroups(25, 'size', 5).sizes, [5, 5, 5, 5, 5])
  assert.deepEqual(planGroups(7, 'size', 3).sizes, [4, 3])
  assert.deepEqual(planGroups(2, 'size', 5).sizes, [2])
})
test('planGroups by count: spread, never more groups than items', () => {
  assert.deepEqual(planGroups(10, 'count', 3).sizes, [4, 3, 3])
  assert.deepEqual(planGroups(3, 'count', 9).sizes, [1, 1, 1])
})
test('planGroups: sizes differ by at most one, sum is n, cap at MAX_GROUPS', () => {
  for (const [n, by, v] of [[29, 'size', 4], [31, 'count', 6], [500, 'size', 1], [500, 'count', 400]]) {
    const p = planGroups(n, by, v)
    assert.equal(p.sizes.reduce((a, b) => a + b, 0), n)
    assert.ok(Math.max(...p.sizes) - Math.min(...p.sizes) <= 1)
    assert.ok(p.count <= MAX_GROUPS)
  }
})
test('planGroups: plain errors', () => {
  assert.ok(planGroups(0, 'size', 3).error)
  assert.ok(planGroups(5, 'size', 0).error)
  assert.ok(planGroups(5, 'count', -2).error)
})
test('dealGroups uses every active item once, none of the switched-off', () => {
  let items = toggleItem(mk(12), 'i3')
  const r = dealGroups(items, 'count', 4, seeded(5))
  const all = r.groups.flat()
  assert.equal(all.length, 11); assert.equal(new Set(all).size, 11); assert.ok(!all.includes('i3'))
  assert.equal(r.rounds, 3); assert.deepEqual(r.groups.map((g) => g.length), [3, 3, 3, 2])
})
test('dealSeeded is repeatable; shuffle keeps all members', () => {
  const a = dealSeeded(mk(10), 'size', 5, 9); const b = dealSeeded(mk(10), 'size', 5, 9)
  assert.deepEqual(a.groups, b.groups)
  assert.deepEqual([...shuffle([1, 2, 3, 4], seeded(1))].sort(), [1, 2, 3, 4])
})
test('dealGroups with nothing on gives an error and no groups', () => {
  const r = dealGroups([], 'size', 3); assert.deepEqual(r.groups, []); assert.ok(r.error)
})
test('swapItems swaps across and inside groups, never mutates, ignores bad spots', () => {
  const g = [['a', 'b'], ['c', 'd']]
  const s = swapItems(g, { g: 0, i: 1 }, { g: 1, i: 0 })
  assert.deepEqual(s, [['a', 'c'], ['b', 'd']]); assert.deepEqual(g, [['a', 'b'], ['c', 'd']])
  assert.deepEqual(swapItems(g, { g: 0, i: 0 }, { g: 0, i: 1 }), [['b', 'a'], ['c', 'd']])
  assert.equal(swapItems(g, { g: 0, i: 0 }, { g: 0, i: 0 }), g)
  assert.equal(swapItems(g, { g: 5, i: 0 }, { g: 0, i: 0 }), g)
})
test('group word is Group, Team or Table', () => {
  assert.equal(groupWord('Team'), 'Team'); assert.equal(groupWord('Gang'), 'Group'); assert.equal(groupLabel('Table', 2), 'Table 3')
})
