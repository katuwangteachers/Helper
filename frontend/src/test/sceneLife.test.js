// lively L9: pupils by the hour, the gate, the curfew. Dec 2026: Mon 7 ... Fri 11, Sat 12, Sun 13.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { curfewOn, gateOpen, sceneLife, walkersAt } from '../lib/sceneLife.js'

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m)
const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('school day: pupils come in at the flag raising, at lunch and at dismissal, none during classes', () => {
  assert.equal(walkersAt(at(8, 6, 0)), 1); assert.equal(walkersAt(at(8, 7, 0)), 3); assert.equal(walkersAt(at(8, 7, 30)), 0)
  assert.equal(walkersAt(at(8, 10, 0)), 0); assert.equal(walkersAt(at(8, 12, 0)), 2); assert.equal(walkersAt(at(8, 13, 0)), 0)
  assert.equal(walkersAt(at(8, 15, 0)), 0); assert.equal(walkersAt(at(8, 17, 0)), 3); assert.equal(walkersAt(at(8, 17, 45)), 1); assert.equal(walkersAt(at(8, 18, 0)), 0)
})

test('weekend: one neighbour at most, early and late; the school grounds are otherwise empty', () => {
  for (const d of [12, 13]) { assert.equal(walkersAt(at(d, 7)), 1); assert.equal(walkersAt(at(d, 12, 45)), 0); assert.equal(walkersAt(at(d, 16)), 1); assert.equal(walkersAt(at(d, 7, 0)) <= 1, true) }
})

test('nobody walks in the curfew night', () => {
  for (const h of [19, 21, 23, 0, 3, 5]) for (const d of [7, 12]) assert.equal(walkersAt(at(d, h)), 0, `${d} ${h}:00`)
})

test('curfew runs 19:00 to 05:30 every day', () => {
  assert.equal(curfewOn(at(8, 18, 59)), false); assert.equal(curfewOn(at(8, 19, 0)), true); assert.equal(curfewOn(at(8, 23, 59)), true)
  assert.equal(curfewOn(at(9, 0, 0)), true); assert.equal(curfewOn(at(9, 5, 29)), true); assert.equal(curfewOn(at(9, 5, 30)), false)
  assert.equal(curfewOn(at(12, 12, 45)), false)
})

test('the gate is open on school days from 05:30 to 19:00 and shut otherwise (all weekend)', () => {
  assert.equal(gateOpen(at(8, 5, 29)), false); assert.equal(gateOpen(at(8, 5, 30)), true); assert.equal(gateOpen(at(8, 18, 59)), true); assert.equal(gateOpen(at(8, 19, 0)), false)
  for (const h of [0, 6, 12, 18]) { assert.equal(gateOpen(at(12, h)), false); assert.equal(gateOpen(at(13, h)), false) }
})

test('sceneLife gives the three words the stage needs', () => {
  assert.deepEqual(sceneLife(at(12, 12, 45)), { walkers: 0, gate: 'closed', curfew: false })
  assert.deepEqual(sceneLife(at(8, 7, 0)), { walkers: 3, gate: 'open', curfew: false })
  assert.deepEqual(sceneLife(at(8, 22, 0)), { walkers: 0, gate: 'closed', curfew: true })
})

test('the stage hands them to the scene as data attributes (the scene stays a pure drawing)', () => {
  const stage = rd('../components/AuthStage.jsx')
  assert.match(stage, /data-walkers=\{life\.walkers\}/); assert.match(stage, /data-gate=\{life\.gate\}/); assert.match(stage, /data-curfew=\{life\.curfew \? 'on' : 'off'\}/)
})
