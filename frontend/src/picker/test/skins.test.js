import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PLACE, DEFAULT_SKIN, DEFAULT_SPEED, HABITATS, SKINS, SKIN_TEXTS, SPEEDS, cleanPlace, cleanSkin, cleanSpeed, effectiveSkin, hopPath, leadMs, lineup, makeBalls, mark, playMs, reelStrip, seeded, shellSwaps, speedMs, stepBalls, wheelEnd, wheelSlots } from '../pick/skins.js'
import { FIL } from '../../lib/lang.js'

test('skin and speed lists: Instant first, unique ids, speeds get faster', () => {
  assert.equal(SKINS[0].id, 'instant')
  assert.equal(new Set(SKINS.map((s) => s.id)).size, SKINS.length)
  const ms = SPEEDS.map((s) => s.ms)
  assert.deepEqual([...ms].sort((a, b) => b - a), ms)
})
test('unknown skin or speed falls back to the default', () => {
  assert.equal(cleanSkin('nope'), DEFAULT_SKIN); assert.equal(cleanSkin(null), DEFAULT_SKIN); assert.equal(cleanSkin('slot'), 'slot')
  assert.equal(cleanSpeed('x'), DEFAULT_SPEED); assert.equal(cleanSpeed('fast'), 'fast')
  assert.equal(speedMs('fast'), 2500); assert.equal(speedMs('zzz'), 4000)
})
test('no motion always gives the Instant plate', () => {
  for (const s of SKINS) assert.equal(effectiveSkin(s.id, true), 'instant')
  assert.equal(effectiveSkin('roulette', false), 'roulette')
  assert.equal(effectiveSkin('bogus', false), 'instant')
})
test('every skin text has a Filipino line', () => { for (const t of SKIN_TEXTS) assert.ok(Object.hasOwn(FIL, t) && FIL[t], t) })
test('the skins have one id and one name each', () => {
  assert.deepEqual(SKINS.map((s) => s.id), ['instant', 'slot', 'roulette', 'card', 'gacha', 'claw', 'scratch', 'balls', 'spotlight', 'chest', 'race', 'balloon'])
})
test('race places: unique, an unknown one falls back, an old saved animal moves to its habitat', () => {
  assert.equal(new Set(HABITATS.map((h) => h.id)).size, HABITATS.length)
  assert.equal(cleanPlace('nope'), DEFAULT_PLACE); assert.equal(cleanPlace('pond'), 'pond'); assert.equal(cleanPlace('frog'), 'pond'); assert.equal(cleanPlace('horse'), 'farm')
})
test('each skin has a length and the speed scales it', () => {
  for (const s of SKINS) assert.equal(s.ms > 0, s.id !== 'instant', s.id)
  assert.equal(playMs('slot', 'normal'), 3400); assert.ok(playMs('slot', 'slow') > 3400 && playMs('slot', 'fast') < 3400)
})
test('the mark: short items whole, longer ones by initials', () => {
  assert.equal(mark('12'), '12'); assert.equal(mark('Ana'), 'Ana'); assert.equal(mark('Bernardo'), 'B'); assert.equal(mark('Maria dela Cruz'), 'MC'); assert.equal(mark(''), '?')
})
test('line-up, reel, wheel and hops all land on the winner', () => {
  const people = ['Ana', 'Ben', 'Cy', 'Di', 'Ed', 'Fe']
  for (let n = 1; n < 40; n++) {
    const rnd = seeded(n)
    const l = lineup(people, 'Cy', 5, rnd); assert.equal(l.list[l.w], 'Cy'); assert.equal(l.list.filter((p) => p === 'Cy').length, 1)
    const r = reelStrip(people, 'Cy', 26, rnd); assert.equal(r.list[r.w], 'Cy')
    const w = wheelSlots(people, 'Cy', rnd); assert.ok(w.list.length >= 12 && w.list.length <= 24); assert.equal(w.list[w.w], 'Cy')
    const turn = ((wheelEnd(w.list.length, w.w, 6) % 360) + 360) % 360
    assert.ok(Math.abs((turn + ((w.w + 0.5) * 360) / w.list.length) % 360) < 1e-6 || Math.abs((turn + ((w.w + 0.5) * 360) / w.list.length) % 360 - 360) < 1e-6)
    assert.equal(hopPath(l.list.length, l.w, 22, rnd).at(-1), l.w)
    for (const p of shellSwaps(3, 6, rnd)) assert.equal(p.length, 7)
  }
  assert.deepEqual(lineup(['Ana'], 'Ana', 5, seeded(1)).list, ['Ana'])
})
test('blower balls stay inside the drum', () => {
  const rnd = seeded(3); const b = makeBalls(12, 13, 2.45, rnd)
  for (let i = 0; i < 200; i++) stepBalls(b, 0.03, 13, 2.45, rnd)
  assert.ok(b.every((p) => Math.hypot(p.x, p.y) <= 13 - 2.45 + 1e-6))
})

test('every skin has an ending lead; the plate waits for it, scaled by speed, shorter when skipped', () => {
  for (const s of SKINS.filter((x) => x.id !== 'instant')) assert.ok(leadMs(s.id, 'normal') > 0, s.id)
  assert.equal(leadMs('chest', 'normal'), 2100)
  assert.equal(leadMs('chest', 'slow'), 3150)
  assert.ok(leadMs('chest', 'normal', true) < leadMs('chest', 'normal'))
  assert.equal(leadMs('instant', 'normal'), 0)
})
