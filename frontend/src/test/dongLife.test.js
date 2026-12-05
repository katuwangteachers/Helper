// avatar A2: when Dong moves, and when he must not.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BLINK_MAX_MS, BLINK_MIN_MS, EYE_RANGE, blinkDelayMs, eyeOffset, motionAllowed, motionFor, seedFrom } from '../lib/dongLife.js'
import { MOOD_NAMES } from '../lib/dongMoods.js'
import { resolveEffects } from '../lib/effects.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const css = read('components/dong.css')
const jsx = read('components/Dong.jsx')
const nothing = { blink: false, wave: false, bob: false, follow: false, marker: 'still' }

test('nothing moves under Calm or Effects Off, reduced motion, a slow computer, a hidden window or print', () => {
  const off = [
    { level: resolveEffects('off').level },                          // Effects Off (the old Calm switch counts as this)
    { level: resolveEffects('on', { reduced: true }).level },        // the computer asks for less motion
    { level: resolveEffects('auto', { memory: 2 }).level },          // Automatic on a slow computer
    { level: 'full', hidden: true },
    { level: 'full', printing: true },
    {},
  ]
  for (const state of off) {
    assert.equal(motionAllowed(state), false, JSON.stringify(state))
    for (const mood of MOOD_NAMES) assert.deepEqual(motionFor(mood, { allowed: motionAllowed(state) }), nothing)
  }
  assert.equal(motionAllowed({ level: 'full', hidden: false, printing: false }), true)
})

test('each mood moves in its own way', () => {
  const on = (mood) => motionFor(mood, { allowed: true })
  assert.deepEqual(on('hello'), { blink: true, wave: true, bob: true, follow: true, marker: 'tick' })
  assert.deepEqual(on('point'), { blink: true, wave: false, bob: false, follow: true, marker: 'tick' })
  assert.deepEqual(on('happy'), { blink: false, wave: false, bob: true, follow: false, marker: 'tick' })
  assert.deepEqual(on('busy'), { blink: true, wave: false, bob: false, follow: false, marker: 'fast' })
  assert.deepEqual(on('worry'), { blink: true, wave: false, bob: false, follow: true, marker: 'tick' })
  assert.deepEqual(on('sleepy'), nothing)
  assert.deepEqual(on('nope'), on('hello'))
})

test('a marker the caller placed is never moved by the clock', () => {
  for (const mood of MOOD_NAMES) assert.equal(motionFor(mood, { allowed: true, held: true }).marker, 'still')
})

test('blinks come every 3 to 7 seconds, not on a fixed beat, and repeat for the same seed', () => {
  const seed = seedFrom('r1')
  const waits = Array.from({ length: 200 }, (_, n) => blinkDelayMs(seed, n))
  for (const w of waits) assert.ok(w >= BLINK_MIN_MS && w <= BLINK_MAX_MS, String(w))
  assert.ok(new Set(waits).size > 150)
  assert.equal(blinkDelayMs(seed, 3), waits[3])
  assert.notEqual(blinkDelayMs(seedFrom('r2'), 0), waits[0])
})

test('the eyes face the pointer and never travel past their range', () => {
  assert.deepEqual(eyeOffset(0, 0), [0, 0])
  assert.deepEqual(eyeOffset(1000, 0), [EYE_RANGE, 0])
  assert.deepEqual(eyeOffset(0, -1000), [0, -EYE_RANGE])
  assert.deepEqual(eyeOffset(100, 0), [EYE_RANGE / 2, 0])
  assert.ok(Math.hypot(...eyeOffset(900, 900)) <= EYE_RANGE + 0.01)
  assert.deepEqual(eyeOffset(NaN, 4), [0, 0])
})

test('dong.css moves nothing unless data-motion is on, and never for reduced motion or print', () => {
  const rules = css.split('@media')[0].replace(/\/\*[^]*?\*\//g, '').replace(/@keyframes[^\n]*\n/g, '')
  const moving = rules.split('\n').filter((l) => /\b(animation|transition)\s*:|\{\s*transform\s*:/.test(l))
  assert.ok(moving.length >= 6)
  for (const l of moving) assert.ok(l.startsWith(".dong[data-motion='on']"), l)
  for (const q of ['prefers-reduced-motion: reduce', 'print']) {
    const line = css.split('\n').find((l) => l.startsWith('@media') && l.includes(q))
    assert.match(line, /animation: none !important; transition: none !important; \}/)
    assert.doesNotMatch(line, /transform/) // "transform: none" would move K2 and the progress marker (SVG transform attributes)
  }
})

test('Dong.jsx asks the Effects setting, window visibility and print, and cleans up after itself', () => {
  assert.match(jsx, /useEffects\(\)/)
  assert.match(jsx, /useTabHidden\(\)/)
  assert.match(jsx, /motionAllowed\(\{ level, hidden, printing \}\)/)
  for (const need of ["'beforeprint'", 'clearTimeout(timer)', "removeEventListener('pointermove'", 'cancelAnimationFrame(frame)']) assert.ok(jsx.includes(need), need)
})

// ---- avatar A8: idle stages, the happy shine and the worry pulse ----
import { IDLE_STEPS, idleAt, idleMood, idleWait, onceFor } from '../lib/dongLife.js'

test('idle stages: awake, a wrist glance at 1 min, a yawn at 3 min, dozing from 5 min', () => {
  assert.equal(idleAt(0), 'awake')
  assert.equal(idleAt(59999), 'awake')
  assert.equal(idleAt(60000), 'wrist')
  assert.equal(idleAt(62399), 'wrist')
  assert.equal(idleAt(62400), 'awake')       // the glance is short
  assert.equal(idleAt(180000), 'yawn')
  assert.equal(idleAt(183000), 'awake')
  assert.equal(idleAt(299999), 'awake')
  assert.equal(idleAt(300000), 'doze')
  assert.equal(idleAt(10 * 60000 * 60), 'doze') // and stays so
  for (const bad of [-5, NaN, undefined, 'x']) assert.equal(idleAt(bad), 'awake')
  assert.equal(IDLE_STEPS.length, 3)
})

test('idleWait gives the time to the next change, and nothing once he dozes (no timer left running)', () => {
  assert.equal(idleWait(0), 60000)
  assert.equal(idleWait(60000), 2400)
  assert.equal(idleWait(62400), 117600)
  assert.equal(idleWait(180000), 3000)
  assert.equal(idleWait(183000), 117000)
  assert.equal(idleWait(300000), null)
  assert.equal(idleWait(999999), null)
})

test('the yawn and the doze close his eyes; the glance and being awake keep his mood', () => {
  for (const m of MOOD_NAMES) {
    assert.equal(idleMood('awake', m), m)
    assert.equal(idleMood('wrist', m), m)
    assert.equal(idleMood('yawn', m), 'sleepy')
    assert.equal(idleMood('doze', m), 'sleepy')
  }
})

test('the glance spins the hands only for moods whose marker already ticks', () => {
  assert.equal(motionFor('hello', { allowed: true, fast: true }).marker, 'fast')
  assert.equal(motionFor('busy', { allowed: true, fast: true }).marker, 'fast')
  assert.equal(motionFor('sleepy', { allowed: true, fast: true }).marker, 'still')       // a sleeping Dong does not spin
  assert.equal(motionFor('hello', { allowed: true, fast: true, held: true }).marker, 'still') // progress holds the marker
  assert.deepEqual(motionFor('hello', { allowed: false, fast: true }), nothing)             // still under Calm, Effects Off, reduced motion
})

test('the shine is for happy and the pulse for worry, and only when motion is allowed', () => {
  assert.deepEqual(onceFor('happy', true), { shine: true, pulse: false })
  assert.deepEqual(onceFor('worry', true), { shine: false, pulse: true })
  for (const m of MOOD_NAMES) assert.deepEqual(onceFor(m, false), { shine: false, pulse: false })
  for (const m of ['hello', 'point', 'busy', 'sleepy']) assert.deepEqual(onceFor(m, true), { shine: false, pulse: false })
})

test('the shine and pulse play once, only under data-motion, and the idle hook cleans up after itself', () => {
  assert.match(css, /\.dong\[data-motion='on'\] \.dong-shine \{[^}]*\b1 both/)
  assert.match(css, /\.dong\[data-motion='on'\] \.dong-pulse \{[^}]*\.4s 1;/)
  assert.doesNotMatch(css, /dong-(shine|pulse)[^{]*\{[^}]*infinite/)
  const idle = read('components/useDongIdle.js')
  for (const need of ['clearTimeout(timer)', 'removeEventListener', "'visibilitychange'", 'document.hidden', 'if (!active) return undefined']) assert.ok(idle.includes(need), need)
  assert.equal((idle.match(/setInterval/g) || []).length, 0)
  const host = read('components/DongHost.jsx')
  assert.match(host, /useDongIdle\(!!shown && motionAllowed\(\{ level, hidden \}\)\)/)
})
