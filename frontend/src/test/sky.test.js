// sky S4 to S7: the real sun and moon. Maths against known values, the scene mapping, and the wiring into the sign-in stage.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PLACE, sunAltitude, moonAltitude, moonPhase, moonTimes, sunRiseSetOfDay } from '../lib/sky.js'
import { skyAt, skyMood, skyVars, moonShape, arcPoint, ARC } from '../lib/skyScene.js'
import { MOODS } from '../lib/clockText.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const manila = (y, m, d, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h - 8, min)) // clock time in Manila (UTC+8)
const hm = (date) => { const x = new Date(+date + 8 * 3600000); return x.getUTCHours() * 60 + x.getUTCMinutes() } // minutes after midnight, Manila
const dayOf = (y, m, d) => sunRiseSetOfDay(manila(y, m, d, 12))

test('sun: Manila sunrise and sunset on 5 Dec 2026, and day length through the year', () => {
  const r = dayOf(2026, 12, 5)
  assert.ok(hm(r.sunrise) >= 6 * 60 && hm(r.sunrise) <= 6 * 60 + 15, `sunrise ${hm(r.sunrise)}`)
  assert.ok(hm(r.sunset) >= 17 * 60 + 15 && hm(r.sunset) <= 17 * 60 + 35, `sunset ${hm(r.sunset)}`)
  const len = (y, m, d) => { const x = dayOf(y, m, d); return (x.sunset - x.sunrise) / 3600000 }
  assert.ok(Math.abs(len(2026, 3, 20) - 12.1) < 0.1, 'equinox: about 12 h 06 min') // near the equator the day is always close to 12 h
  assert.ok(len(2026, 6, 21) > len(2026, 12, 21) + 0.8)
  assert.ok(len(2026, 6, 21) < 13.2 && len(2026, 12, 21) > 11.1)
})

test('sun: height is below the horizon at midnight, near 75 degrees at the equinox noon, and highest around local noon', () => {
  assert.ok(sunAltitude(+manila(2026, 12, 5, 0)) < -60)
  assert.ok(Math.abs(sunAltitude(+manila(2026, 3, 20, 12)) - (90 - PLACE.lat)) < 1.5)
  const noon = sunAltitude(+manila(2026, 12, 5, 11, 45))
  assert.ok(noon > sunAltitude(+manila(2026, 12, 5, 9)) && noon > sunAltitude(+manila(2026, 12, 5, 15)))
})

test('moon phase matches the almanac within about half a day (new and full moons)', () => {
  const near = (iso, want) => { const p = moonPhase(new Date(iso)).phase; const d = Math.min(Math.abs(p - want), 1 - Math.abs(p - want)); assert.ok(d < 0.02, `${iso}: ${p}`) }
  for (const iso of ['2000-01-06T18:14:00Z', '2024-04-08T18:21:00Z', '2026-12-09T00:52:00Z']) near(iso, 0)
  for (const iso of ['2024-12-15T09:02:00Z', '2025-01-13T22:27:00Z', '2026-12-24T01:28:00Z']) near(iso, 0.5)
  assert.ok(moonPhase(new Date('2026-12-09T00:52:00Z')).fraction < 0.02)
  assert.ok(moonPhase(new Date('2026-12-24T01:28:00Z')).fraction > 0.98)
})

test('moon phase: waxing and waning, quarters, and the lit part grows then shrinks', () => {
  const at = (d) => moonPhase(manila(2026, 12, d, 20))
  assert.equal(at(5).waxing, false)   // waning crescent before the new moon of 9 Dec
  assert.equal(at(16).waxing, true)   // first quarter about 16 Dec
  assert.ok(Math.abs(at(16).fraction - 0.5) < 0.12)
  const f = [10, 12, 14, 16, 18, 20, 22, 24].map((d) => at(d).fraction)
  for (let i = 1; i < f.length; i += 1) assert.ok(f[i] > f[i - 1], `waxing ${f}`)
  const g = [26, 28, 30].map((d) => at(d).fraction)
  assert.ok(g[0] > g[1] && g[1] > g[2])
})

test('moon position: up at midnight at the full moon, down at noon, rises about 50 minutes later each day', () => {
  assert.ok(moonAltitude(+manila(2026, 12, 24, 0)) > 60)
  assert.ok(moonAltitude(+manila(2026, 12, 24, 12)) < 0)
  const rise = (d) => moonTimes(manila(2026, 12, d, 12)).rise
  for (const d of [5, 6, 7, 8]) { const gap = (rise(d + 1) - rise(d)) / 60000 - 1440; assert.ok(gap > 30 && gap < 80, `day ${d}: ${gap}`) }
  const m = moonTimes(manila(2026, 12, 5, 12)) // 5 Dec: a waning crescent, up by day
  assert.equal(m.up, true); assert.ok(m.set > +manila(2026, 12, 5, 12)); assert.ok(m.rise < +manila(2026, 12, 5, 12))
})

test('skyMood: night under -6 degrees, dawn in the morning and golden hour in the evening below 15, day above', () => {
  assert.equal(skyMood(-20, true), 'night'); assert.equal(skyMood(-6.1, false), 'night')
  assert.equal(skyMood(-5, true), 'dawn'); assert.equal(skyMood(14, true), 'dawn')
  assert.equal(skyMood(-5, false), 'golden'); assert.equal(skyMood(14, false), 'golden')
  assert.equal(skyMood(15, true), 'day'); assert.equal(skyMood(60, false), 'day')
})

test('the sky through 5 Dec 2026 in Manila: night, dawn, day, golden hour, night; every mood is one the palettes know', () => {
  const m = (h, min = 0) => skyAt(manila(2026, 12, 5, h, min)).mood
  assert.deepEqual([0, 5, 6, 7, 9, 12, 15, 17].map((h) => m(h)), ['night', 'night', 'dawn', 'dawn', 'day', 'day', 'day', 'golden'])
  assert.equal(m(18, 30), 'night'); assert.equal(m(22), 'night')
  for (let h = 0; h < 24; h += 0.5) assert.ok(MOODS.includes(skyAt(manila(2026, 12, 5, Math.floor(h), (h % 1) * 60)).mood))
})

test('the sun travels: east in the morning, high at noon, west in the evening, hidden behind the hills at night', () => {
  const s = (h, min = 0) => skyAt(manila(2026, 12, 5, h, min)).sun
  const xs = [7, 9, 11, 13, 15, 17].map((h) => s(h).x)
  for (let i = 1; i < xs.length; i += 1) assert.ok(xs[i] > xs[i - 1], `x ${xs}`)
  assert.ok(s(12).y < s(9).y && s(12).y < s(16).y)
  assert.ok(s(12).y < 200)
  assert.equal(s(12).up, true); assert.equal(s(22).up, false)
  assert.deepEqual([s(2).x, s(2).y], [ARC.x0, ARC.base]) // before sunrise: waiting on the east side
  assert.deepEqual([s(21).x, s(21).y], [ARC.x1, ARC.base]) // after sunset: on the west side
  assert.ok(s(6, 30).y > 500 && s(17, 15).y > 500) // low near sunrise and sunset
})

test('the moon: only drawn while up, fades in and out, dimmer by day, same arc as the sun', () => {
  const mo = (h, min = 0) => skyAt(manila(2026, 12, 5, h, min)).moon
  assert.equal(mo(0).up, false); assert.equal(mo(0).opacity, 0)
  assert.equal(mo(5).up, true); assert.equal(mo(5).opacity, 1)    // night, up
  assert.equal(mo(12).up, true); assert.equal(mo(12).opacity, 0.55) // day, up: faint, as in real life
  assert.equal(mo(20).up, false)
  assert.ok(mo(3).x < mo(5).x && mo(5).x < mo(9).x && mo(9).x < mo(13).x)
  const edge = skyAt(new Date(+moonTimes(manila(2026, 12, 5, 12)).rise + 4 * 60000)).moon // 4 minutes after it rises: still faint
  assert.ok(edge.opacity > 0 && edge.opacity < 1)
})

test('nothing streaks across the sky: from one minute to the next the sun and moon move only a little, across two whole days', () => {
  let prev = skyAt(manila(2026, 12, 5, 0))
  for (let i = 1; i <= 2 * 24 * 60; i += 3) {
    const cur = skyAt(new Date(+manila(2026, 12, 5, 0) + i * 60000))
    for (const k of ['sun', 'moon']) {
      const gap = Math.hypot(cur[k].x - prev[k].x, cur[k].y - prev[k].y)
      assert.ok(gap < 30 || (cur[k].up === false && prev[k].up === false) , `${k} jumped ${gap.toFixed(1)} at minute ${i}`)
    }
    prev = cur
  }
})

test('an internet offset shifts the shape of the moon, not its position', () => {
  const t = manila(2026, 12, 5, 5)
  const a = skyAt(t), b = skyAt(t, PLACE, 0.02), z = skyAt(t, PLACE, 0), bad = skyAt(t, PLACE, NaN)
  assert.equal(z.moon.phase, a.moon.phase); assert.equal(bad.moon.phase, a.moon.phase)
  assert.ok(Math.abs(b.moon.phase - (a.moon.phase + 0.02)) < 1e-9); assert.notEqual(a.moon.shape.d, b.moon.shape.d)
  assert.equal(a.moon.x, b.moon.x); assert.equal(a.moon.y, b.moon.y)
  assert.equal(skyAt(t, PLACE, 1.02).moon.phase.toFixed(6), b.moon.phase.toFixed(6)) // a whole month is nothing
  assert.ok(skyAt(manila(2026, 12, 24, 9), PLACE, 0).moon.fraction > 0.98)
  assert.ok(skyAt(manila(2026, 12, 24, 9), PLACE, 0.1).moon.fraction < 0.98) // a shifted phase gives a matching lit fraction
})

test('moonShape: new has nothing lit, full is a whole disc, quarters are a half, waning is mirrored', () => {
  assert.equal(moonShape(0).new, true); assert.equal(moonShape(0.5).new, false); assert.equal(moonShape(0.25).new, false)
  const arcs = (s) => s.d.match(/A([\d.]+) ([\d.]+) 0 0 ([01])/g).map((a) => a.match(/[\d.]+/g).map(Number))
  const q = arcs(moonShape(0.25)); assert.equal(q[1][0], 0) // the terminator of a quarter is a straight line: ellipse width 0 (rendered as a line)
  assert.equal(arcs(moonShape(0.5))[1][0], 54) // full: the terminator is the far limb
  assert.equal(arcs(moonShape(0.5))[1][4], 1)  // gibbous side
  assert.equal(arcs(moonShape(0.1))[1][4], 0)  // crescent side
  assert.ok(arcs(moonShape(0.1))[1][0] > 40)   // a thin crescent
  assert.equal(moonShape(0.1).flip, false); assert.equal(moonShape(0.9).flip, true); assert.equal(moonShape(0.9).d, moonShape(0.1).d)
  assert.equal(moonShape(1.1).d, moonShape(0.1).d); assert.equal(moonShape(-0.1).flip, true)
})

test('arcPoint runs from the east end to the west end and peaks in the middle', () => {
  assert.deepEqual(arcPoint(0), { x: ARC.x0, y: ARC.base }); assert.deepEqual(arcPoint(1).x, ARC.x1)
  assert.equal(arcPoint(0.5).y, ARC.base - ARC.rise); assert.equal(arcPoint(0.5).x, (ARC.x0 + ARC.x1) / 2)
})

test('skyVars gives the stage its css variables', () => {
  const v = skyVars(skyAt(manila(2026, 12, 5, 12)))
  assert.deepEqual(Object.keys(v).sort(), ['--scene-moon-o', '--scene-moon-x', '--scene-moon-y', '--scene-sun-x', '--scene-sun-y'])
  for (const k of Object.keys(v)) assert.match(v[k], /^[\d.]+(px)?$/)
})

test('wiring: the stage uses the sky, the scene draws the phase, the css glides and Off/Calm switch the glide off', () => {
  const stage = rd('../components/AuthStage.jsx'), scene = rd('../components/LoginScene.jsx'), css = rd('../components/loginScene.css'), motion = rd('../components/authMotion.css')
  assert.match(stage, /skyAt\(now, undefined, moonOffset\)/); assert.match(stage, /style=\{skyVars\(sky\)\}/); assert.match(stage, /moon=\{sky\.moon\.shape\}/)
  assert.match(scene, /clipPath id="ls-moon-lit"/); assert.match(scene, /ls-moon-dark/); assert.match(scene, /scale\(-1 1\)/)
  assert.match(css, /\.ls-moon \{ transform: translate\(var\(--scene-moon-x/)
  assert.match(motion, /\.ls-sun \{ transition: transform 60s linear, opacity \.6s linear; \}/); assert.match(motion, /\.ls-moon \{ transition: transform 60s linear, opacity 60s linear; \}/)
  assert.match(motion, /\.auth-stage\[data-calm='on'\] \*[^{]*\{ animation: none !important; transition: none !important; \}/)
  assert.match(rd('../effects.css'), /data-effects='off'\] \*/)
  assert.ok(!/fetch|XMLHttpRequest|WebSocket/.test(rd('../lib/sky.js') + rd('../lib/skyScene.js')), 'the maths never touches the network')
})

test('the sun has no rays, and its brightness changes at once while only its travel glides for a minute', () => {
  const m = readFileSync(new URL('../components/authMotion.css', import.meta.url), 'utf8'), scene = readFileSync(new URL('../components/LoginScene.jsx', import.meta.url), 'utf8')
  assert.ok(!/ls-rays|RAYS/.test(scene))
  assert.match(m, /\.ls-sun \{ transition: transform 60s linear, opacity \.6s linear; \}/)
  assert.match(m, /\.ls-moon \{ transition: transform 60s linear, opacity 60s linear; \}/)
})
