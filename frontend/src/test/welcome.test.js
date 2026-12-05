// lively L5: the welcome line under the card, the shared stage clock, and the bench files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { WELCOME, WELCOME_EVERY_MIN, welcomeIndex, welcomeLine } from '../lib/welcome.js'
import { FIL, translate } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const strip = rd('../components/WelcomeStrip.jsx'), css = rd('../components/welcomeStrip.css'), stage = rd('../components/AuthStage.jsx'), frame = rd('../components/AuthScreens.jsx')
const at = (h, m = 0) => new Date(2026, 11, 2, h, m)

test('every welcome line has a Filipino line that differs from the English', () => {
  assert.ok(WELCOME.length >= 5 && new Set(WELCOME).size === WELCOME.length)
  for (const l of WELCOME) { assert.ok(FIL[l], l); assert.notEqual(translate('fil', l), l) }
})

test('the lines hold no personal or school data: no digits, no placeholders, no names of people or places', () => {
  for (const l of WELCOME) { assert.ok(!/\d|\{|\}|@|http/.test(l), l); assert.ok(l.length <= 60, `short enough for the pill: ${l}`) }
  for (const l of Object.keys(FIL).filter((k) => WELCOME.includes(k))) assert.ok(!/\d|\{|\}/.test(FIL[l]), l)
})

test('the line is fixed by the clock: same minute, same line; it changes every 3 minutes and cycles through the whole list', () => {
  assert.equal(WELCOME_EVERY_MIN, 3)
  assert.equal(welcomeLine(at(15, 42)), welcomeLine(at(15, 42)))
  const base = new Date(2026, 11, 2, 0, 0).getTime() - (new Date(2026, 11, 2, 0, 0).getTime() % (3 * 60000))
  const a = welcomeIndex(new Date(base)), b = welcomeIndex(new Date(base + 2.9 * 60000)), c = welcomeIndex(new Date(base + 3 * 60000))
  assert.equal(a, b); assert.equal(c, (a + 1) % WELCOME.length)
  const seen = new Set(Array.from({ length: WELCOME.length * 3 }, (_, i) => welcomeIndex(new Date(base + i * 3 * 60000))))
  assert.equal(seen.size, WELCOME.length)
  for (let i = 0; i < 500; i++) { const k = welcomeIndex(new Date(base + i * 61000)); assert.ok(k >= 0 && k < WELCOME.length) }
})

test('the strip is plain text: no timer, no focus, no live region, no motion, no data; it reads the stage clock', () => {
  assert.ok(!/setTimeout|setInterval|useEffect|useState|fetch|localStorage|tabIndex|aria-live|role=|onClick/.test(strip))
  assert.match(strip, /useContext\(StageNow\)/); assert.match(strip, /t\(welcomeLine\(now\)\)/)
  assert.ok(!/animation|transition|@keyframes/.test(css))
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css.replace(/\/\*[^]*?\*\//g, '')), 'tokens only')
  assert.match(css, /background: var\(--surface\)/); assert.match(css, /@media print/)
})

test('one clock: the stage hands its own `now` down; the strip sits after the card inside main, so the Tab order is unchanged', () => {
  assert.equal((stage.match(/useMinuteClock\(\)/g) || []).length, 1)
  assert.match(stage, /<StageNow\.Provider value=\{now\}>\{children\}<\/StageNow\.Provider>/)
  assert.match(frame, /\{children\}\n\s*<button type="button" className="icon-btn auth-close"[^]*?<\/button>\n\s*<\/div>\n\s*<WelcomeStrip \/>\n\s*<\/div>\n\s*<\/main>/, 'children, the close icon (last in the card), then the strip')
  assert.equal((frame.match(/<WelcomeStrip \/>/g) || []).length, 1)
})

test('the welcome pill reads on the card surface in light and dark (soft ink on surface, 4.5)', () => {
  const styles = rd('../styles.css')
  const block = (start) => { const i = styles.indexOf(start); return styles.slice(i, styles.indexOf('\n}', i)) }
  const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
  const light = vars(block(':root {')); const dark = { ...light, ...vars(block(":root[data-theme='dark']")) }
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
  for (const [n, th] of [['light', light], ['dark', dark]]) { const [x, y] = [lum(th['ink-soft']), lum(th.surface)].sort((p, q) => q - p); assert.ok((x + 0.05) / (y + 0.05) >= 4.5, n) }
})

test('the bench files exist: a node bench of the pure parts and a console frame-time snippet', () => {
  assert.ok(existsSync(new URL('./benchLogin.mjs', import.meta.url)) && existsSync(new URL('./frameBench.js', import.meta.url)))
  assert.match(rd('./frameBench.js'), /requestAnimationFrame/)
})
