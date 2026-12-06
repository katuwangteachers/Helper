import test from 'node:test'
import assert from 'node:assert/strict'
import { BAR_IDLE_MS, PRESENT_TEXTS, barFades, barShown, escLeaves, fullKeyOk } from '../stage/present.js'
import { FIL } from '../../lib/lang.js'

const key = (k, extra = {}) => ({ key: k, target: { tagName: 'DIV' }, ...extra })

test('F toggles full screen; F or f, nothing else', () => {
  assert.equal(fullKeyOk(key('f')), true)
  assert.equal(fullKeyOk(key('F')), true)
  assert.equal(fullKeyOk(key('g')), false)
  assert.equal(fullKeyOk(null), false)
})
test('F is ignored with a modifier, a repeat, while composing, when handled, or with a pop-up open', () => {
  for (const x of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { repeat: true }, { isComposing: true }, { defaultPrevented: true }]) assert.equal(fullKeyOk(key('f', x)), false)
  assert.equal(fullKeyOk(key('f'), true), false)
})
test('F is ignored while typing in a field but works on a button', () => {
  for (const t of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(fullKeyOk({ key: 'f', target: { tagName: t } }), false)
  assert.equal(fullKeyOk({ key: 'f', target: { tagName: 'DIV', isContentEditable: true } }), false)
  assert.equal(fullKeyOk({ key: 'f', target: { tagName: 'BUTTON' } }), true)
})
test('Esc leaves only in full screen, and a pop-up takes it first', () => {
  assert.equal(escLeaves({ key: 'Escape' }, { full: true }), true)
  assert.equal(escLeaves({ key: 'Escape' }, { full: false }), false)
  assert.equal(escLeaves({ key: 'Escape' }, { full: true, modalOpen: true }), false)
  assert.equal(escLeaves({ key: 'Escape', defaultPrevented: true }, { full: true }), false)
  assert.equal(escLeaves({ key: 'Enter' }, { full: true }), false)
  assert.equal(escLeaves(null, { full: true }), false)
})
test('the bar fades only with full effects and no reduced-motion request', () => {
  assert.equal(barFades({ level: 'full', reduced: false }), true)
  assert.equal(barFades({ level: 'calm', reduced: false }), false)
  assert.equal(barFades({ level: 'off', reduced: false }), false)
  assert.equal(barFades({ level: 'full', reduced: true }), false)
  assert.equal(barFades(), true)
})
test('the bar is shown until idle, always when it cannot fade, and while focus is inside', () => {
  assert.equal(barShown({ fades: true, idle: false }), true)
  assert.equal(barShown({ fades: true, idle: true }), false)
  assert.equal(barShown({ fades: false, idle: true }), true)
  assert.equal(barShown({ fades: true, idle: true, focusWithin: true }), true)
})
test('idle time is 3 seconds', () => assert.equal(BAR_IDLE_MS, 3000))
test('the full-screen chrome texts have a Filipino line', () => { for (const t of PRESENT_TEXTS) assert.ok(Object.hasOwn(FIL, t) && FIL[t], t) })
