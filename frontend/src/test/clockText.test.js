// lively L2: clock text, greeting, mood, date and the sign-in clock's rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { moodOf, greetingOf, timeParts, timeText, dateText, msToNextMinute, cleanClock24, MOODS } from '../lib/clockText.js'
import { FIL, translate } from '../lib/lang.js'

const at = (h, m = 0, s = 0, ms = 0) => new Date(2026, 11, 2, h, m, s, ms)
const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('mood boundaries: 04:59/05:00, 07:59/08:00, 15:59/16:00, 17:59/18:00, midnight', () => {
  const cases = [[4, 59, 'night'], [5, 0, 'dawn'], [7, 59, 'dawn'], [8, 0, 'day'], [15, 59, 'day'], [16, 0, 'golden'], [17, 59, 'golden'], [18, 0, 'night'], [0, 0, 'night'], [23, 59, 'night']]
  for (const [h, m, want] of cases) assert.equal(moodOf(at(h, m)), want, `${h}:${m}`)
  assert.deepEqual([...new Set([...Array(24).keys()].map((h) => moodOf(at(h))))].sort(), [...MOODS].sort())
})

test('greeting: morning 5-12, afternoon 12-18, evening 18-5', () => {
  const g = (h, m = 0) => greetingOf(at(h, m))
  assert.equal(g(4, 59), 'Good evening'); assert.equal(g(5), 'Good morning'); assert.equal(g(11, 59), 'Good morning')
  assert.equal(g(12), 'Good afternoon'); assert.equal(g(17, 59), 'Good afternoon'); assert.equal(g(18), 'Good evening'); assert.equal(g(0), 'Good evening')
})

test('12-hour and 24-hour time, midnight and noon', () => {
  assert.equal(timeText(at(0, 5)), '12:05 AM'); assert.equal(timeText(at(12, 0)), '12:00 PM')
  assert.equal(timeText(at(9, 7)), '9:07 AM'); assert.equal(timeText(at(15, 45)), '3:45 PM'); assert.equal(timeText(at(23, 59)), '11:59 PM')
  assert.equal(timeText(at(0, 5), true), '00:05'); assert.equal(timeText(at(9, 7), true), '09:07'); assert.equal(timeText(at(15, 45), true), '15:45')
  assert.deepEqual(timeParts(at(15, 45), true), { h: '15', m: '45', suffix: '' })
  assert.deepEqual(timeParts(at(15, 45)), { h: '3', m: '45', suffix: 'PM' })
})

test('date in English and Filipino, all months and days', () => {
  assert.equal(dateText(at(10), 'en'), 'Wednesday, December 2, 2026')
  assert.equal(dateText(at(10), 'fil'), 'Miyerkules, Disyembre 2, 2026')
  assert.equal(dateText(new Date(2026, 0, 5), 'fil'), 'Lunes, Enero 5, 2026')
  const fil = new Set(), en = new Set()
  for (let d = 0; d < 366; d++) { const x = new Date(2026, 0, 1 + d); fil.add(dateText(x, 'fil').split(',')[0]); en.add(dateText(x, 'en').split(',')[0]) }
  assert.equal(fil.size, 7); assert.equal(en.size, 7)
  assert.equal(dateText(at(10), 'xx'), dateText(at(10), 'en'))
})

test('daylight saving: a day that is 23 or 25 hours long still gives the right wall-clock text', () => {
  // Built from local parts, so whatever the PC zone does, the text follows the wall clock.
  for (const [y, mo, d] of [[2026, 2, 8], [2026, 10, 1], [2026, 2, 29]]) for (const h of [0, 1, 2, 3, 12]) {
    const x = new Date(y, mo, d, h, 30); assert.equal(timeText(x, true), `${String(x.getHours()).padStart(2, '0')}:30`)
  }
})

test('msToNextMinute is 1 to 60000 and lands on the minute', () => {
  assert.equal(msToNextMinute(at(9, 0, 0, 0)), 60000); assert.equal(msToNextMinute(at(9, 0, 59, 999)), 1); assert.equal(msToNextMinute(at(9, 0, 30, 500)), 29500)
  for (const s of [0, 1, 29, 58, 59]) assert.ok(msToNextMinute(at(9, 5, s, 250)) >= 1 && msToNextMinute(at(9, 5, s, 250)) <= 60000)
})

test('the 24-hour choice: only "1" means 24-hour', () => {
  assert.equal(cleanClock24('1'), true); assert.equal(cleanClock24(true), true)
  for (const v of ['0', '', null, undefined, 'yes', 1]) assert.equal(cleanClock24(v), false)
})

test('every clock text has a Filipino line', () => {
  for (const k of ['Good morning', 'Good afternoon', 'Good evening', 'Switch to 24-hour time', 'Switch to 12-hour time']) {
    assert.ok(FIL[k], k); assert.notEqual(translate('fil', k), k)
  }
  assert.equal(translate('fil', 'Good morning'), 'Magandang umaga'); assert.equal(translate('fil', 'Good afternoon'), 'Magandang hapon'); assert.equal(translate('fil', 'Good evening'), 'Magandang gabi')
})

test('no database or school data: the clock reads only the PC clock, the language and one browser setting', () => {
  const lib = rd('../lib/clockText.js'), jsx = rd('../components/LoginClock.jsx'), hook = rd('../components/useMinuteClock.js')
  assert.ok(!/^\s*import\b/m.test(lib), 'clockText.js must stay import-free')
  assert.ok(!/localStorage|fetch|indexedDB|window\.|document\./.test(lib))
  const imports = (src) => [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).sort()
  assert.deepEqual(imports(jsx), ['../lib/clockText.js', './LangContext.jsx', 'react'])
  assert.deepEqual(imports(hook), ['../lib/clockText.js', 'react'])
  assert.ok(!/setInterval|setTimeout/.test(jsx) && !/setInterval/.test(hook), 'one timer per minute, not every second')
})

test('the minute clock sleeps while hidden, re-syncs on return, is not a live region, and is shared by the stage', () => {
  const hook = rd('../components/useMinuteClock.js'), jsx = rd('../components/LoginClock.jsx'), stage = rd('../components/AuthStage.jsx')
  assert.match(hook, /document\.hidden/); assert.match(hook, /visibilitychange/); assert.match(hook, /clearTimeout/)
  assert.match(hook, /removeEventListener\('visibilitychange'/); assert.match(hook, /removeEventListener\('focus'/)
  assert.ok(!/aria-live|role="timer"/.test(jsx))
  assert.equal((stage.match(/useMinuteClock\(\)/g) || []).length, 1, 'one clock for scene and text')
  assert.match(stage, /<LoginClock now=\{now\} mood=\{sky\.mood\} \/>/)
})

test('clock css: tokens only, colon pulse off for reduced motion and print', () => {
  const css = rd('../components/loginClock.css')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css.replace(/\/\*[^]*?\*\//g, '')))
  assert.match(css, /prefers-reduced-motion: reduce\)[^}]*lc-colon[^}]*animation: none/)
  assert.match(css, /@media print/)
  assert.ok(!/(^|[^-])(width|height|top|left)\s*:[^;}]*[^;}]*\}\s*50%/.test(css))
})
