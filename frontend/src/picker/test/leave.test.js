import test from 'node:test'
import assert from 'node:assert/strict'
import { LEAVE_MS, REDUCED_LEAVE_MS, flipDelta, foldInset, leaveMs, leaveVars, nextPhase } from '../pick/leave.js'

test('phases go play, reveal, leave, done and stay done', () => {
  assert.deepEqual(['play', 'reveal', 'leave', 'done', 'x'].map(nextPhase), ['reveal', 'leave', 'done', 'done', 'done'])
})
test('the fold lasts 0.45 s, follows the speed, stays within limits, and is short with reduced motion', () => {
  assert.equal(leaveMs(1), LEAVE_MS)
  assert.ok(leaveMs(2) > leaveMs(1) && leaveMs(0.4) < leaveMs(1))
  assert.equal(leaveMs(100), 900)
  assert.equal(leaveMs(0.01), 250)
  assert.equal(leaveMs(0), LEAVE_MS)
  assert.equal(leaveMs(2, true), REDUCED_LEAVE_MS)
})
test('foldInset: the stage box inside the window', () => {
  assert.deepEqual(foldInset({ left: 100, top: 200, right: 700, bottom: 600, width: 600, height: 400 }, 1000, 800), { top: 200, right: 300, bottom: 200, left: 100 })
})
test('foldInset: missing, empty, or outside boxes give null; edges are clamped', () => {
  assert.equal(foldInset(null, 1000, 800), null)
  assert.equal(foldInset({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, 1000, 800), null)
  assert.equal(foldInset({ left: 1200, top: 0, right: 1500, bottom: 100, width: 300, height: 100 }, 1000, 800), null)
  assert.deepEqual(foldInset({ left: -20, top: -5, right: 1010, bottom: 400, width: 1030, height: 405 }, 1000, 800), { top: 0, right: 0, bottom: 400, left: 0 })
})
test('flipDelta moves centre to centre and never grows', () => {
  const d = flipDelta({ left: 400, top: 300, width: 200, height: 100 }, { left: 100, top: 100, width: 100, height: 50 })
  assert.deepEqual(d, { dx: -350, dy: -225, s: 0.5 })
  assert.equal(flipDelta({ left: 0, top: 0, width: 50, height: 50 }, { left: 0, top: 0, width: 500, height: 500 }).s, 1)
  assert.deepEqual(flipDelta(null, null), { dx: 0, dy: 0, s: 1 })
  assert.equal(flipDelta({ left: 0, top: 0, width: 1000, height: 1000 }, { left: 0, top: 0, width: 10, height: 10 }).s, 0.3)
})
test('leaveVars: all variables, aim falls back to the stage, null without a stage', () => {
  const stage = { left: 100, top: 100, right: 900, bottom: 500, width: 800, height: 400 }
  const plate = { left: 400, top: 300, width: 200, height: 100 }
  const v = leaveVars({ stage, plate, aim: null }, 1000, 600)
  assert.deepEqual(Object.keys(v), ['--lt', '--lr', '--lb', '--ll', '--pdx', '--pdy', '--ps'])
  assert.equal(v['--ll'], '100px'); assert.equal(v['--lb'], '100px')
  assert.equal(leaveVars({ stage: null, plate, aim: null }, 1000, 600), null)
})
