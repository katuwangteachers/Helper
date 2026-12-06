import test from 'node:test'
import assert from 'node:assert/strict'
import { KEYS, KEY_TEXTS, actionFor, findClashes, hintsFor, keysFor } from '../keys/keys.js'
import { FIL } from '../../lib/lang.js'

const press = (key, o = {}) => ({ key, target: { tagName: 'DIV' }, ...o })

test('no key is used twice on one screen, and the clash finder really finds one', () => {
  assert.deepEqual(findClashes(), [])
  const bad = [...KEYS, { id: 'x', scope: 'pick', keys: ['n'], show: 'N', text: 'x' }]
  assert.deepEqual(findClashes(bad).map((c) => [c.mode, c.key, c.a, c.b]), [['pick', 'n', 'pick', 'x']])
  const bad2 = [...KEYS, { id: 'y', scope: 'page', keys: ['p'], show: 'P', text: 'y' }]
  assert.equal(findClashes(bad2).length, 2) // P is used in both screens
})
test('the keys of the plan work on their screens only', () => {
  assert.equal(actionFor(press(' '), 'pick'), 'pick'); assert.equal(actionFor(press('N'), 'pick'), 'pick')
  assert.equal(actionFor(press('u'), 'pick'), 'putBack'); assert.equal(actionFor(press('r'), 'pick'), 'startOver'); assert.equal(actionFor(press('p'), 'pick'), 'preview')
  assert.equal(actionFor(press(' '), 'groups'), 'deal'); assert.equal(actionFor(press('d'), 'groups'), 'deal'); assert.equal(actionFor(press('p'), 'groups'), 'previewGroups')
  assert.equal(actionFor(press('u'), 'groups'), null); assert.equal(actionFor(press('d'), 'pick'), null)
  assert.equal(actionFor(press('i'), 'groups'), 'modePick'); assert.equal(actionFor(press('G'), 'pick'), 'modeGroups')
  assert.equal(actionFor(press('?', { shiftKey: true }), 'pick'), 'help'); assert.equal(actionFor(press('m'), 'groups'), 'mute')
})
test('F and Esc are in the table but not handled here (useFullScreen does them)', () => {
  assert.equal(actionFor(press('f'), 'pick'), null); assert.equal(actionFor(press('Escape'), 'pick'), null)
  assert.ok(KEYS.some((k) => k.id === 'full' && k.own)); assert.ok(KEYS.some((k) => k.id === 'leave' && k.own))
})
test('no key fires while typing, with Ctrl / Alt / Meta, held down, or with a pop-up open', () => {
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) assert.equal(actionFor(press('n', { target: { tagName: tag } }), 'pick'), null)
  assert.equal(actionFor(press('n', { target: { isContentEditable: true } }), 'pick'), null)
  assert.equal(actionFor(press('b', { ctrlKey: true }), 'pick'), null); assert.equal(actionFor(press('n', { ctrlKey: true }), 'pick'), null)
  assert.equal(actionFor(press('n', { altKey: true }), 'pick'), null); assert.equal(actionFor(press('n', { metaKey: true }), 'pick'), null)
  assert.equal(actionFor(press('n', { repeat: true }), 'pick'), null); assert.equal(actionFor(press('n', { defaultPrevented: true }), 'pick'), null)
  assert.equal(actionFor(press('n'), 'pick', { modalOpen: true }), null); assert.equal(actionFor(null, 'pick'), null)
})
test('Space on a focused button is the button\'s own click; letters still work there', () => {
  assert.equal(actionFor(press(' ', { target: { tagName: 'BUTTON' } }), 'pick'), null)
  assert.equal(actionFor(press(' ', { target: { tagName: 'DIV', getAttribute: () => 'button' } }), 'pick'), null)
  assert.equal(actionFor(press('n', { target: { tagName: 'BUTTON' } }), 'pick'), 'pick')
})
test('no key of the table is Ctrl+B or a modifier combination, and only Esc is not a single letter (besides Space and ?)', () => {
  for (const k of KEYS) for (const key of k.keys) assert.ok(/^[a-z]$/.test(key) || [' ', '?', 'escape'].includes(key), key)
})
test('the strip shows only strip keys, per screen, and Esc only as "F / Esc"', () => {
  assert.deepEqual(hintsFor('pick').map((k) => k.id), ['leave', 'help', 'mute', 'pick', 'putBack', 'startOver', 'preview'])
  assert.deepEqual(hintsFor('groups').map((k) => k.id), ['leave', 'help', 'mute', 'deal', 'previewGroups'])
  assert.equal(keysFor('pick').filter((k) => k.scope === 'groups').length, 0)
})
test('every key text has a Filipino line', () => { for (const t of KEY_TEXTS) assert.ok(Object.hasOwn(FIL, t) && FIL[t], t) })
