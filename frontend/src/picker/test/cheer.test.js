import test from 'node:test'
import assert from 'node:assert/strict'
import { CHEER, cheerKey, cheerLine, cheerShows } from '../dong/dongLines.js'

test('cheer lines: only at volume On, never muted, rotate, no item slot', () => {
  assert.equal(cheerLine('pick', { volume: 'on' }, { n: 0 }), CHEER.pick[0])
  assert.equal(cheerLine('pick', { volume: 'on' }, { n: CHEER.pick.length }), CHEER.pick[0])
  assert.equal(cheerLine('pick', { volume: 'important' }), null)
  assert.equal(cheerLine('pick', { volume: 'off' }), null)
  assert.equal(cheerLine('pick', { volume: 'on', muted: true }), null)
  assert.equal(cheerLine('nope', { volume: 'on' }), null)
  for (const l of Object.values(CHEER).flat()) assert.ok(!l.includes('{'), l)
})
test('Dong is hidden in a skin only when the volume is Off', () => {
  assert.equal(cheerShows('on'), true)
  assert.equal(cheerShows('important'), true)
  assert.equal(cheerShows('off'), false)
})

import { SKINS } from '../pick/skins.js'
import { GSKINS } from '../group/groupSkins.js'
test('every skin has its own cheer while it plays and when it is done (4 to 70 chars, no item slot)', () => {
  for (const s of SKINS.filter((x) => x.id !== 'instant')) {
    for (const base of ['pick', 'pickDone']) {
      const k = cheerKey(base, s.id); assert.equal(k, `${base}:${s.id}`, k)
      assert.ok(CHEER[k].length >= 2, k)
    }
  }
  for (const s of GSKINS.filter((x) => x.id !== 'instant')) for (const base of ['groups', 'groupsDone']) assert.equal(cheerKey(base, s.id), `${base}:${s.id}`)
  for (const l of Object.values(CHEER).flat()) assert.ok(l.length >= 4 && l.length <= 70, l)
})
test('a skin with no lines of its own uses the general ones', () => {
  assert.equal(cheerKey('pick', 'nope'), 'pick'); assert.equal(cheerKey('pickDone', ''), 'pickDone')
  assert.equal(cheerLine(cheerKey('pick', 'slot'), { volume: 'on' }, { n: 0 }), 'Pull the lever!')
})
