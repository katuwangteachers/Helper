import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_SPARKS, IDLE_MS, dialTicks, groupOutlines, hashSeed, isStill, rng, sparks, stageMessage, stageState } from '../stage/waiting.js'

const mk = (n, off = []) => Array.from({ length: n }, (_, i) => ({ id: `i${i + 1}`, text: `Item ${i + 1}`, on: !off.includes(i) }))

test('dial: 12 ticks, long at 12, 3, 6 and 9', () => {
  const t = dialTicks()
  assert.equal(t.length, 12)
  assert.deepEqual(t.filter((x) => x.long).map((x) => x.deg), [0, 90, 180, 270])
})
test('same list = same layout; another list differs', () => {
  const a = mk(10); const s = hashSeed(a.map((i) => i.text))
  assert.deepEqual(sparks(s), sparks(s))
  assert.notDeepEqual(sparks(s), sparks(hashSeed(['x'])))
  assert.notEqual(hashSeed(['a', 'b']), hashSeed(['ab']))
})
test('sparks: capped, x inside', () => {
  assert.equal(sparks(3, 99).length, MAX_SPARKS)
  for (const s of sparks(3)) assert.ok(s.x >= 4 && s.x <= 96 && s.dur > 0)
})
test('rng: repeatable, between 0 and 1', () => {
  const a = rng(5); const b = rng(5)
  for (let i = 0; i < 20; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1) }
})
test('group outlines follow size or number, capped', () => {
  assert.equal(groupOutlines(10), 3)
  assert.equal(groupOutlines(10, { size: 5 }), 2)
  assert.equal(groupOutlines(10, { count: 6 }), 6)
  assert.equal(groupOutlines(500), 8)
  assert.equal(groupOutlines(0), 0)
})
test('stage state and message', () => {
  assert.equal(stageState({ mode: 'pick', total: 0, on: 0 }), 'empty')
  assert.equal(stageState({ mode: 'pick', total: 3, on: 0 }), 'short')
  assert.equal(stageState({ mode: 'groups', total: 3, on: 1 }), 'short')
  assert.equal(stageState({ mode: 'groups', total: 3, on: 2 }), 'ready')
  assert.equal(stageState({ mode: 'pick', total: 3, on: 1 }), 'ready')
  assert.equal(stageMessage('ready', 'pick'), '')
  assert.match(stageMessage('empty', 'pick'), /empty/)
  assert.match(stageMessage('short', 'groups'), /2 items/)
})
test('still when calm, reduced, hidden or idle a minute', () => {
  assert.equal(isStill({}), false)
  assert.equal(isStill({ effects: 'calm' }), true)
  assert.equal(isStill({ reduced: true }), true)
  assert.equal(isStill({ hidden: true }), true)
  assert.equal(isStill({ idleMs: IDLE_MS - 1 }), false)
  assert.equal(isStill({ idleMs: IDLE_MS }), true)
})
