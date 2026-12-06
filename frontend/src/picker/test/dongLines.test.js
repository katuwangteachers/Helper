import test from 'node:test'
import assert from 'node:assert/strict'
import { EVENTS, MAX_PER_DRAW, allKeys, mayTalk, problemEvent, sayLine } from '../dong/dongLines.js'

const MOODS = ['hello', 'point', 'busy', 'happy', 'worry', 'sleepy']

test('every event has a known mood and short lines (2 lines at most, under 70 characters)', () => {
  for (const [k, e] of Object.entries(EVENTS)) {
    assert.ok(MOODS.includes(e.mood), k)
    assert.ok(e.lines.length >= 1, k)
    for (const l of e.lines) assert.ok(l.length <= 70, l)
  }
  assert.equal(new Set(allKeys()).size, allKeys().length, 'no line twice')
})
test('volume: off is silent, important keeps only problems and results', () => {
  assert.equal(mayTalk('ready', { volume: 'off' }), false)
  assert.equal(mayTalk('empty', { volume: 'off' }), false)
  assert.equal(mayTalk('ready', { volume: 'important' }), false)
  assert.equal(mayTalk('empty', { volume: 'important' }), true)
  assert.equal(mayTalk('result', { volume: 'important', phase: 'revealed' }), true)
  assert.equal(mayTalk('ready', { volume: 'on' }), true)
})
test('M mutes everything', () => {
  for (const e of Object.keys(EVENTS)) assert.equal(mayTalk(e, { muted: true, phase: 'revealed' }), false)
})
test('no spoiler: the item is never named before the reveal', () => {
  assert.equal(sayLine('result', { phase: 'drawing' }, { vars: { item: 'Ana' } }), null)
  assert.equal(sayLine('result', { phase: 'idle' }, { vars: { item: 'Ana' } }), null)
  assert.match(sayLine('result', { phase: 'revealed' }, { vars: { item: 'Ana' } }).text, /Ana/)
  for (const s of [0, 1, 2]) assert.ok(!/Ana/.test(sayLine('drawing', { phase: 'drawing' }, { seed: s, vars: { item: 'Ana' } }).text))
})
test('a result with no item says nothing (never "And it\'s !")', () => {
  assert.equal(sayLine('result', { phase: 'revealed' }, { vars: { item: '  ' } }), null)
  assert.equal(sayLine('result', { phase: 'revealed' }, {}), null)
})
test('during the show only show comments; at most 2 per draw but the result always comes', () => {
  assert.equal(mayTalk('swapped', { phase: 'drawing' }), false)
  assert.equal(mayTalk('drawing', { phase: 'drawing', spoken: 0 }), true)
  assert.equal(mayTalk('almost', { phase: 'drawing', spoken: MAX_PER_DRAW }), false)
  assert.equal(mayTalk('result', { phase: 'revealed', spoken: MAX_PER_DRAW }), true)
  assert.equal(mayTalk('groupsDealt', { phase: 'revealed', spoken: MAX_PER_DRAW }), true)
})
test('variants rotate by seed and fill the slots; unknown event is quiet', () => {
  const a = sayLine('ready', {}, { seed: 0 }).text; const b = sayLine('ready', {}, { seed: 1 }).text
  assert.notEqual(a, b)
  assert.equal(sayLine('ready', {}, { seed: 3 }).text, a)
  assert.equal(sayLine('groupsDealt', { phase: 'revealed' }, { vars: { n: 4, size: 5 } }).text.includes('{'), false)
  assert.equal(sayLine('dealing', { phase: 'drawing' }, { vars: { round: 2, rounds: 4 } }).text, 'Round 2 of 4')
  assert.equal(sayLine('nope'), null)
})
test('translate hook is used before the slots are filled', () => {
  const tr = (x) => (x === 'Round {round} of {rounds}' ? 'Ikot {round} sa {rounds}' : x)
  assert.equal(sayLine('dealing', { phase: 'drawing' }, { vars: { round: 1, rounds: 3 }, tr }).text, 'Ikot 1 sa 3')
})
test('long items are cut so the bubble stays short', () => {
  assert.ok(sayLine('result', { phase: 'revealed' }, { vars: { item: 'x'.repeat(100) } }).text.length < 70)
})
test('problems follow the same rule as the stage', () => {
  assert.deepEqual(problemEvent({ mode: 'pick', total: 0, on: 0 }), { event: 'empty', vars: {} })
  assert.deepEqual(problemEvent({ mode: 'groups', total: 5, on: 1 }), { event: 'few', vars: { n: 2 } })
  assert.equal(problemEvent({ mode: 'pick', total: 5, on: 1 }), null)
})

import { baseEvent, muteKeyOk } from '../dong/dongLines.js'
import { FIL } from '../../lib/lang.js'

test('resting line: the problem, else ready', () => {
  assert.equal(baseEvent({ mode: 'pick', total: 0, on: 0 }).event, 'empty')
  assert.equal(baseEvent({ mode: 'groups', total: 4, on: 1 }).event, 'few')
  assert.equal(baseEvent({ mode: 'pick', total: 4, on: 3 }).event, 'ready')
})
test('M key: not in fields, buttons, with Ctrl/Alt/Meta or with a pop-up open', () => {
  assert.equal(muteKeyOk({ key: 'm', target: { tagName: 'DIV' } }), true)
  assert.equal(muteKeyOk({ key: 'M', target: { tagName: 'DIV' } }), true)
  assert.equal(muteKeyOk({ key: 'm', target: { tagName: 'INPUT' } }), false)
  assert.equal(muteKeyOk({ key: 'm', target: { tagName: 'TEXTAREA' } }), false)
  assert.equal(muteKeyOk({ key: 'm', target: { isContentEditable: true } }), false)
  assert.equal(muteKeyOk({ key: 'm', ctrlKey: true, target: {} }), false)
  assert.equal(muteKeyOk({ key: 'm', target: {} }, true), false)
  assert.equal(muteKeyOk({ key: 'x', target: {} }), false)
})
test('every Dong line and picker page word has a Filipino line, with the same {slots}', () => {
  const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join()
  for (const k of allKeys()) { assert.ok(FIL[k], k); assert.equal(slots(FIL[k]), slots(k), k) }
  for (const k of ['Mute Dong', 'Wake Dong', 'Dong', 'Stage', 'Group', 'No items', 'Import from a file', 'Import a file', 'This file could not be read.']) assert.ok(FIL[k], k)
})
