import test from 'node:test'
import assert from 'node:assert/strict'
import { makeItems } from '../lists/items.js'
import { initDraw, pick, seeded } from '../pick/draw.js'
import { FIL } from '../../lib/lang.js'
import { historyTexts, itemsSig, loadRound, parseRound, roundStorageKey, saveRound, serializeRound, MAX_HISTORY } from '../pick/round.js'

const items = () => makeItems(['Ana', 'Ben', 'Cy']).items
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

test('a round survives save and load for the same list', () => {
  const it = items(); let st = initDraw(false); const rng = seeded(3)
  st = pick(it, st, rng).state; st = pick(it, st, rng).state
  const s = mem(); saveRound(s, 'class:1', st, it)
  assert.deepEqual(loadRound(s, 'class:1', it), st)
  assert.equal(loadRound(s, 'class:2', it).history.length, 0)
})
test('repeats switch is saved with the round', () => {
  const it = items(); const s = mem(); saveRound(s, 'quick', { ...initDraw(true) }, it)
  assert.equal(loadRound(s, 'quick', it, false).repeats, true)
})
test('other texts or another order: a fresh round, repeats kept', () => {
  const it = items(); const st = pick(it, initDraw(true), seeded(1)).state
  const text = serializeRound(st, it)
  const other = makeItems(['Ana', 'Cy', 'Ben']).items
  const r = parseRound(text, other)
  assert.deepEqual(r, { repeats: true, round: [], history: [] })
  assert.notEqual(itemsSig(it), itemsSig(other))
})
test('garbage, wrong shapes and unknown ids are safe', () => {
  const it = items()
  for (const t of ['', 'nope', '{}', '{"sig":1}', 'null', '[]']) assert.deepEqual(parseRound(t, it, false), initDraw(false))
  const good = JSON.parse(serializeRound(initDraw(false), it))
  assert.deepEqual(parseRound(JSON.stringify({ ...good, round: ['i1', 'zz', 5], history: ['i2', 'zz'] }), it), { repeats: false, round: ['i1'], history: ['i2'] })
})
test('storage that throws never breaks a pick', () => {
  const bad = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') } }
  assert.deepEqual(loadRound(bad, 'quick', items(), false), initDraw(false))
  saveRound(bad, 'quick', initDraw(false), items())
  assert.deepEqual(loadRound(null, 'quick', items(), false), initDraw(false))
})
test('history is capped and the key is per list', () => {
  const it = items(); const st = { repeats: true, round: [], history: Array.from({ length: MAX_HISTORY + 50 }, () => 'i1') }
  assert.equal(JSON.parse(serializeRound(st, it)).history.length, MAX_HISTORY)
  assert.notEqual(roundStorageKey('a'), roundStorageKey('b'))
})
test('historyTexts: newest first, at most n', () => {
  const it = items()
  assert.deepEqual(historyTexts(it, { history: ['i1', 'i2', 'i3'] }, 2), ['Cy', 'Ben'])
  assert.deepEqual(historyTexts(it, { history: [] }), [])
})
test('Pick one words have Filipino lines', () => {
  for (const k of ['Picked:', 'Pick', 'Put last pick back', 'Start over', 'Allow repeats', 'All {n} items stay in play.', '{n} left in this round', 'Earlier picks']) assert.ok(FIL[k], k)
})
