// avatar A1: Dong's data and drawing rules. Dong.jsx is read as text (like a11y.test.js), so this runs in Node without a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARMS, CHEEK, EYES, LETTERS, MOODS, MOOD_NAMES, MOUTHS, SIZES, SLATE, TICKS, VIEW, cleanMood, heightPx, pt, sizePx } from '../lib/dongMoods.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const jsx = read('components/Dong.jsx')
const logo = read('components/BrandLogo.jsx')
const css = read('components/dong.css')

test('there are six moods and each one draws a real face and real arm poses', () => {
  assert.deepEqual(MOOD_NAMES, ['hello', 'point', 'happy', 'busy', 'worry', 'sleepy'])
  for (const n of MOOD_NAMES) {
    const m = MOODS[n]
    assert.ok(EYES.includes(m.eyes), `${n}: eyes`)
    assert.ok(MOUTHS[m.mouth], `${n}: mouth`)
    assert.ok(ARMS.left[m.left], `${n}: left arm`)
    assert.ok(ARMS.right[m.right], `${n}: right arm`)
    assert.equal(m.look.length, 2, `${n}: look`)
  }
})

test('an unknown mood falls back to hello, never throws', () => {
  assert.equal(cleanMood('nope'), 'hello')
  assert.equal(cleanMood(undefined), 'hello')
  assert.equal(cleanMood('busy'), 'busy')
})

test('sizes: three named sizes, a plain width, and a safe default', () => {
  assert.deepEqual(SIZES, { sm: 96, md: 128, lg: 160 })
  assert.equal(sizePx('lg'), 160)
  assert.equal(sizePx(200), 200)
  assert.equal(sizePx(10), 128)
  assert.equal(sizePx('huge'), 128)
  assert.equal(heightPx(SIZES.md), Math.round((128 * VIEW.h) / VIEW.w))
})

test('the bezel has the same 12 ticks as the Katuwang emblem, and K2 is the same two strokes', () => {
  assert.equal((TICKS.match(/M/g) || []).length, 12)
  assert.equal(pt(0, 50), '60.00 10.00')
  for (const d of LETTERS) assert.ok(logo.includes(d), `BrandLogo.jsx no longer has the stroke ${d}`)
  const tickRule = /big \? 48\.6 : 49\.4\)\}L\$\{pt\(i \* 30, big \? 52\.4 : 51\.6/
  assert.match(logo, tickRule)
})

test('every arm, glove and held sheet stays inside the drawing area', () => {
  const pad = 6
  for (const side of ['left', 'right']) {
    for (const [name, a] of Object.entries(ARMS[side])) {
      assert.ok(a.x - pad >= VIEW.x && a.x + pad <= VIEW.x + VIEW.w, `${side} ${name}: x`)
      assert.ok(a.y - pad >= VIEW.y && a.y + pad <= VIEW.y + VIEW.h, `${side} ${name}: y`)
    }
  }
  const wave = ARMS.right.wave
  assert.ok(wave.x + 11 <= VIEW.x + VIEW.w, 'the held sheet fits on the right')
  assert.ok(wave.y - 28 >= VIEW.y, 'the held sheet fits at the top')
})

test('Dong.jsx is a named, translated-ready svg that reads its data from lib/dongMoods.js', () => {
  assert.match(jsx, /<svg[^>]*role="img"[^>]*aria-label=\{title\}/)
  assert.match(jsx, /useId/)
  assert.match(jsx, /from '\.\.\/lib\/dongMoods\.js'/)
  assert.match(jsx, /cleanMood\(mood\)/)
  assert.match(jsx, /title = 'Dong'/)
})

test('Dong.jsx stays light: no intervals, no storage, no network (motion rules are tested in dongLife.test.js)', () => {
  for (const bad of ['setInterval', 'localStorage', 'fetch(', 'animate(']) assert.ok(!jsx.includes(bad), `Dong.jsx uses ${bad}`)
})

test('only brand colours are used (gold, silver, slate and the soft cheek)', () => {
  const allowed = new Set(['#F1D77A', '#D4AF37', '#B8932B', '#FFFFFF', '#E2E8F0', '#A8B2BD', '#5E4A10', '#FFF3C9', '#1E262C', '#E5806C'])
  const found = new Set([...jsx.matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0].toUpperCase()))
  for (const h of found) assert.ok(allowed.has(h), `${h} is not a brand colour`)
  assert.equal(SLATE, '#1E262C')
  assert.equal(CHEEK, '#E5806C')
})
