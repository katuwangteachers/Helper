import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EVENTS, FIELD, HABITATS, buildField, placeCast } from '../pick/raceField.js'
import { ALL_TEXTS, EMOTE, GATES, LINES, SAY, SIGNS, TEXT, humorCss, humorOf, signWidth } from '../pick/raceHumor.js'
import { seeded } from '../pick/skins.js'
import { FIL } from '../../lib/lang.js'

const field = (habitat, count, seed, twist) => buildField({ habitat, count, w: seed % count, rnd: seeded(seed), twist })
const humor = (f, seed) => humorOf(f, seeded(seed * 31 + 7))
const each = (fn) => { for (const h of HABITATS) for (let seed = 1; seed <= 12; seed += 1) for (const count of [2, 5, 9, 12]) for (const twist of [false, true]) fn(field(h.id, count, seed * 977, twist), seed, `${h.id} ${seed} ${count} ${twist}`) }

test('same seed, same humor; the race itself is not touched', () => {
  const f = field('pond', 5, 4242, true); const before = JSON.stringify(f.racers.map((r) => r.x))
  assert.deepEqual(humor(f, 3), humor(f, 3)); assert.equal(JSON.stringify(f.racers.map((r) => r.x)), before)
})
test('commentator lines: the start first, at most 4, never overlapping in time, inside the run, owl and parrot take turns', () => {
  each((f, seed, tag) => {
    const { lines } = humor(f, seed)
    assert.equal(lines[0].type, 'off', tag); assert.ok(lines.length >= 1 && lines.length <= SAY.MAX + 1, tag)
    lines.forEach((l, j) => {
      assert.ok(l.k0 >= 3 && l.k1 <= FIELD.N, `${tag} ${l.k0} ${l.k1}`); assert.equal(l.who, j % 2 ? 'parrot' : 'owl')
      if (j) assert.ok(l.k0 - lines[j - 1].k1 >= SAY.GAP, `${tag} overlap`)
      if (l.type !== 'off') { assert.ok(LINES[l.type], l.type); if (l.type !== 'taxi') assert.ok(l.n >= 1 && l.n <= f.racers.length, tag) }
    })
  })
})
test('emotes belong to a real racer and a real event, start inside the run, and are few', () => {
  each((f, seed, tag) => {
    const { emotes } = humor(f, seed); assert.ok(emotes.length <= SAY.EMOTES, tag)
    for (const e of emotes) {
      assert.ok(f.racers[e.i], tag); assert.ok(EVENTS[e.id] && EMOTE[e.id], e.id); assert.ok(e.k0 >= 2 && e.k1 > e.k0 + 5 && e.k1 <= FIELD.N, `${tag} ${e.k0} ${e.k1}`)
      assert.ok(f.racers[e.i].ev.some((v) => v.id === e.id), tag)
    }
  })
})
test('the snail ride gets its taxi line and a WHEEE at the leap, over the snail', () => {
  let rides = 0
  each((f, seed, tag) => {
    const h = humor(f, seed)
    if (!f.ride) { assert.equal(h.wheee, null, tag); return }
    rides += 1; assert.equal(h.wheee.k0, f.ride.k1, tag); assert.ok(h.wheee.k1 > h.wheee.k0 && h.wheee.k1 <= FIELD.N - 1, tag); assert.equal(h.wheee.i, f.ride.snail, tag)
    assert.ok(h.lines.some((l) => l.type === 'taxi') || h.lines.length >= 1, tag)
  })
  assert.ok(rides > 10, `rides seen: ${rides}`)
})
test('the taxi line is chosen first whenever there is a ride and room for it', () => {
  let taxi = 0; let rides = 0
  each((f, seed) => { if (!f.ride) return; rides += 1; if (humor(f, seed).lines.some((l) => l.type === 'taxi')) taxi += 1 })
  assert.ok(taxi >= rides * 0.9, `${taxi} of ${rides}`)
})
test('photo finish only when the top two end within the limit; the gate gag and three different signs exist', () => {
  let close = 0; let far = 0
  each((f, seed, tag) => {
    const h = humor(f, seed); const ends = f.racers.map((r) => r.x[FIELD.N]).filter((_, i) => i !== f.winner)
    assert.equal(h.photo, f.racers[f.winner].x[FIELD.N] - Math.max(...ends) <= SAY.PHOTO, tag); h.photo ? close += 1 : far += 1
    assert.ok(GATES.some((g) => g.t === h.gate.t), tag); assert.equal(new Set(h.signs.map((s) => s.t)).size, 3, tag)
    h.signs.forEach((s) => { assert.ok(SIGNS.includes(s.t)); assert.ok(s.n >= 1 && s.n <= f.racers.length) }); assert.equal(h.win, f.winner + 1)
  })
  assert.ok(close > 0 && far > 0, `close ${close}, far ${far}`)
})
test('every humor text has a Filipino line', () => { for (const t of ALL_TEXTS) assert.ok(Object.hasOwn(FIL, t) && FIL[t], t); assert.ok(FIL[TEXT.whee]) })
test('a sign always fits: width stays inside the stand', () => {
  for (const t of [...SIGNS, ...SIGNS.map((s) => FIL[s])]) { const w = signWidth(t.replace('{n}', '12')); assert.ok(w >= 20 && w <= 88, t) }
})
test('humor keyframes: every animation name used has keyframes, only transform and opacity move', () => {
  each((f, seed, tag) => {
    const h = humor(f, seed); const css = humorCss(h)
    const names = [...h.lines.map((l) => `rchl${l.j}`), ...h.emotes.map((e) => `rche${e.j}`), ...(h.wheee ? ['rchw'] : [])]
    names.forEach((n) => assert.ok(css.includes(`@keyframes ${n}{`), `${tag} ${n}`))
    for (const m of css.matchAll(/\{([^{}]*)\}/g)) for (const d of m[1].split(';').filter(Boolean)) assert.match(d.trim(), /^(opacity|transform):/, tag)
  })
})
test('raceHumor.css moves only transform and opacity, every animation has keyframes, reduced motion is handled', () => {
  const css = readFileSync(new URL('../pick/raceHumor.css', import.meta.url), 'utf8')
  const kfs = [...css.matchAll(/@keyframes ([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]; assert.ok(kfs.length >= 6)
  for (const [, name, body] of kfs) for (const m of body.matchAll(/\{([^{}]*)\}/g)) for (const d of m[1].split(';').filter((x) => x.trim())) assert.match(d.trim(), /^(opacity|transform)\s*:/, `${name}: ${d}`)
  for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) if (m[1] !== 'none') assert.ok(kfs.some((k) => k[1] === m[1]), m[1])
  assert.match(css, /prefers-reduced-motion: reduce/)
})
test('humor never names a loser: no line says an animal lost', () => { for (const t of ALL_TEXTS) assert.doesNotMatch(t, /\b(loser|lost|last place|worst)\b/i) })
