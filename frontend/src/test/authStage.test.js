// lively L1: the sign-in wordmark must be readable on the card in both themes, and the stage must be pure decoration.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BRAND } from '../brand.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const styles = rd('../styles.css')
const block = (start) => { const i = styles.indexOf(start); return styles.slice(i, styles.indexOf('\n}', i)) }
const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = vars(block(':root {'))
const dark = { ...light, ...vars(block(":root[data-theme='dark']")) }
const hex = (th, n, d = 0) => { const v = th[n]; const r = /^var\(--([\w-]+)\)$/.exec(v || ''); if (r && d < 4) return hex(th, r[1], d + 1); assert.match(v, /^#[0-9A-Fa-f]{6}$/, `--${n}: ${v}`); return v }
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

const auth = rd('../components/authScreens.css')
const rule = /\.auth-brand \.kw-lockup\s*\{([^}]*)\}/.exec(auth)

test('the wordmark text is the full name and is drawn by the lockup', () => {
  assert.equal(BRAND.wordmark, 'KATUWANG')
  assert.match(rd('../components/BrandLockup.jsx'), /<span className="kw-word">\{BRAND\.wordmark\}<\/span>/)
})

test('on the sign-in card the lockup takes the card tokens, not the side-panel white', () => {
  assert.ok(rule, 'missing .auth-brand .kw-lockup rule')
  assert.match(rule[1], /--lockup-ink:\s*var\(--ink\)/)
  assert.match(rule[1], /--lockup-sub:\s*var\(--accent-text\)/)
})

test('name and subtitle pass contrast on the card in light and dark', () => {
  for (const [n, th] of [['light', light], ['dark', dark]]) {
    assert.ok(ratio(hex(th, 'ink'), hex(th, 'surface')) >= 4.5, `${n}: name`)
    assert.ok(ratio(hex(th, 'accent-text'), hex(th, 'surface')) >= 4.5, `${n}: subtitle`)
  }
})

test('the stage itself holds no text, timers or data (the clock has its own test)', () => {
  const jsx = rd('../components/AuthStage.jsx')
  assert.equal((jsx.match(/aria-hidden="true"/g) || []).length, 1) // the scene; the clock is information, not decoration
  assert.ok(!/setInterval|setTimeout|fetch|localStorage|import .*\/db\//.test(jsx))
  assert.match(rd('../components/AuthScreens.jsx'), /<AuthStage[^>]*>[^]*<\/AuthStage>/)
})

test('stage css uses tokens only', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(rd('../components/authStage.css').replace(/\/\*[^]*?\*\//g, '')))
})
