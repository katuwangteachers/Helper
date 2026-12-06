import test from 'node:test'
import assert from 'node:assert/strict'
import { makeItems, toggleItem } from '../lists/items.js'
import { eligible, initDraw, leftCount, pick, putBack, reconcile, seeded, spinRun, startOver } from '../pick/draw.js'

const items3 = () => makeItems(['a', 'b', 'c']).items

test('seeded is repeatable and in [0,1)', () => {
  const a = seeded(7); const b = seeded(7)
  for (let i = 0; i < 20; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1) }
})
test('no repeats: every item once, then a fresh round', () => {
  const items = items3(); let st = initDraw(false); const rng = seeded(1); const got = []
  for (let k = 0; k < 3; k++) { const r = pick(items, st, rng); got.push(r.id); st = r.state; assert.equal(r.fresh, false); assert.equal(r.last, k === 2) }
  assert.deepEqual([...got].sort(), ['i1', 'i2', 'i3'])
  const r = pick(items, st, rng)
  assert.equal(r.fresh, true); assert.equal(r.state.round.length, 1); assert.equal(r.state.history.length, 4)
})
test('repeats on: never "last", never fresh, round stays empty', () => {
  const items = items3(); let st = initDraw(true)
  for (let k = 0; k < 10; k++) { const r = pick(items, st, seeded(k + 1)); st = r.state; assert.equal(r.last, false); assert.equal(r.fresh, false) }
  assert.equal(st.round.length, 0); assert.equal(st.history.length, 10); assert.equal(leftCount(items, st), 3)
})
test('switched-off items are never picked; none on gives null', () => {
  let items = toggleItem(items3(), 'i2')
  let st = initDraw(false)
  for (let k = 0; k < 6; k++) { const r = pick(items, st, seeded(k + 3)); assert.notEqual(r.id, 'i2'); st = r.state }
  items = items.map((i) => ({ ...i, on: false }))
  assert.equal(pick(items, initDraw(), seeded(1)), null)
})
test('rng at 0 and at the top edge stay inside the pool', () => {
  const items = items3()
  assert.equal(pick(items, initDraw(), () => 0).id, 'i1')
  assert.equal(pick(items, initDraw(), () => 0.9999999).id, 'i3')
})
test('putBack returns the last pick to the round; empty history is a no-op', () => {
  const items = items3(); const st0 = initDraw()
  assert.equal(putBack(st0), st0)
  const r = pick(items, st0, seeded(2)); const back = putBack(r.state)
  assert.deepEqual(back.round, []); assert.deepEqual(back.history, []); assert.ok(eligible(items, back).includes(r.id))
})
test('startOver clears the round, keeps the history', () => {
  const items = items3(); const r = pick(items, initDraw(), seeded(2)); const s = startOver(r.state)
  assert.deepEqual(s.round, []); assert.equal(s.history.length, 1)
})
test('reconcile drops ids that are gone', () => {
  const st = { repeats: false, round: ['i1', 'i9'], history: ['i9', 'i1'] }
  const r = reconcile(items3(), st); assert.deepEqual(r.round, ['i1']); assert.deepEqual(r.history, ['i1'])
})
test('spinRun ends on the final id', () => {
  const run = spinRun(items3(), 'i2', 8, seeded(4))
  assert.equal(run.length, 8); assert.equal(run.at(-1), 'i2')
  assert.deepEqual(spinRun([], 'i1'), [])
})
