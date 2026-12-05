// lively L4b: blue DepEd roof, Philippine flag, and the school-week flag schedule (up Monday raising to Friday retreat, down on the weekend).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flagUp, FLAG_RAISE, FLAG_RETREAT } from '../lib/clockText.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = rd('../components/loginScene.css'), scene = rd('../components/LoginScene.jsx'), stage = rd('../components/AuthStage.jsx'), motion = rd('../components/authMotion.css')
// Dec 2026: Mon 7, Tue 8, Wed 9, Thu 10, Fri 11, Sat 12, Sun 13 (and Mon Nov 30)
const at = (d, h, m = 0, mo = 11) => new Date(2026, mo, d, h, m)

test('the times are the ones in the plan: raising Monday 07:00, retreat Friday 16:30', () => {
  assert.deepEqual(FLAG_RAISE, { h: 7, m: 0 }); assert.deepEqual(FLAG_RETREAT, { h: 16, m: 30 })
})

test('Monday: down until the raising at 07:00, up from 07:00', () => {
  assert.equal(flagUp(at(7, 0, 0)), false); assert.equal(flagUp(at(7, 6, 59)), false)
  assert.equal(flagUp(at(7, 7, 0)), true); assert.equal(flagUp(at(7, 23, 59)), true)
})

test('Tuesday to Thursday: up all day and all night (no daily retreat)', () => {
  for (const d of [8, 9, 10]) for (const h of [0, 3, 6, 7, 12, 16, 18, 23]) assert.equal(flagUp(at(d, h)), true, `day ${d} ${h}:00`)
})

test('Friday: up until 16:29, retreat from 16:30', () => {
  assert.equal(flagUp(at(11, 0, 0)), true); assert.equal(flagUp(at(11, 16, 29)), true)
  assert.equal(flagUp(at(11, 16, 30)), false); assert.equal(flagUp(at(11, 23, 59)), false)
})

test('Saturday and Sunday: no flag, all day', () => {
  for (const d of [12, 13]) for (const h of [0, 6, 7, 12, 16, 17, 23]) assert.equal(flagUp(at(d, h)), false, `day ${d} ${h}:00`)
})

test('the week repeats: the Monday after is raised again at 07:00; month and year boundaries do not matter', () => {
  assert.equal(flagUp(at(14, 6, 59)), false); assert.equal(flagUp(at(14, 7, 0)), true)
  assert.equal(flagUp(new Date(2026, 10, 30, 7, 0)), true) // Mon 30 Nov
  assert.equal(flagUp(new Date(2026, 11, 2, 15, 42)), true) // Wed 2 Dec, the screenshot
  assert.equal(flagUp(new Date(2027, 0, 1, 12, 0)), true)   // Fri 1 Jan 2027, before the retreat
  assert.equal(flagUp(new Date(2027, 0, 2, 12, 0)), false)  // Sat 2 Jan 2027
})

test('the roof is blue in every mood and the flag colours are tokens in every palette', () => {
  const blocks = [...css.matchAll(/\.auth-stage[^{]*\{([^}]*)\}/g)].map((m) => m[1]).filter((b) => /--scene-roof/.test(b))
  assert.equal(blocks.length, 4)
  for (const b of blocks) {
    const hex = /--scene-roof:\s*#([0-9A-Fa-f]{6})/.exec(b)[1]
    const [r, g, bl] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
    assert.ok(bl > r + 20 && bl > g, `roof #${hex} is not blue`)
  }
  for (const t of ['scene-flag-blue', 'scene-flag-red', 'scene-flag-white']) assert.match(css, new RegExp(`--${t}:\\s*#[0-9A-Fa-f]{6}`))
  assert.match(css, /--scene-flag-blue: #0038A8; --scene-flag-red: #CE1126/) // the flag's official blue and red in daylight
})

test('the flag is drawn: blue over red, white triangle, a gold sun and three stars, on a pole with a finial', () => {
  for (const c of ['ls-flag-rise', 'ls-flag', 'ls-pf-blue', 'ls-pf-red', 'ls-pf-white', 'ls-pf-gold', 'ls-finial']) assert.ok(scene.includes(c), c)
  assert.equal((scene.match(/ls-pf-gold/g) || []).length, 4, 'one sun and three stars')
  assert.ok(scene.indexOf('ls-pf-blue') < scene.indexOf('ls-pf-red') && scene.indexOf('ls-pf-red') < scene.indexOf('ls-pf-white'))
})

test('the stage hands the school week to the scene, and the flag rises or sinks by transform and opacity only', () => {
  assert.match(stage, /data-flag=\{flagUp\(now\) \? 'up' : 'down'\}/)
  assert.match(css, /data-flag='down'\] \.ls-flag-rise \{[^}]*translateY\(236px\)[^}]*opacity: 0/)
  assert.match(css, /\.ls-flag-rise \{[^}]*transition: transform 20s linear/)
  assert.ok(!/(top|left|height|width)\s*:/.test(css.match(/\.ls-flag-rise \{[^}]*\}/)[0]))
})

test('Calm and "reduce motion" make the flag change instantly; the sway still lives on its own group', () => {
  assert.match(motion, /data-calm='on'\] \*[^{]*\{ animation: none !important; transition: none !important; \}/)
  assert.match(motion, /prefers-reduced-motion: reduce\) \{ \.auth-stage \*[^}]*transition: none !important/)
  assert.match(motion, /\.ls-flag \{[^}]*animation: as-flag/)
})
