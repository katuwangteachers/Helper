import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typedSlice, easeOutCubic, rollValue, staggerMs, beatPath } from '../lib/motion.js'
import { FIL } from '../lib/lang.js'
import { readFileSync } from 'node:fs'

test('rollValue: starts at 0, ends exactly at the target, never goes past it, never down', () => {
  assert.equal(rollValue(250, 0), 0)
  assert.equal(rollValue(250, 1), 250)
  assert.equal(rollValue(250, 5), 250)
  let last = -1
  for (let p = 0; p <= 1; p += 0.05) { const v = rollValue(250, p); assert.ok(v >= last && v <= 250); last = v }
  assert.equal(rollValue(-3, 1), 0)
  assert.equal(rollValue('x', 1), 0)
  assert.equal(easeOutCubic(2), 1)
})
test('staggerMs: 100ms steps, capped', () => {
  assert.equal(staggerMs(0), 0)
  assert.equal(staggerMs(3), 300)
  assert.equal(staggerMs(40), 600)
})
test('beatPath: stays inside the box and spans the full width', () => {
  const d = beatPath(800)
  assert.ok(d.startsWith('M0 14') && d.endsWith('H800'))
  for (const n of d.match(/-?\d+(\.\d+)?/g).map(Number)) assert.ok(n >= 0 && n <= 800)
})
test('Home counter labels have a Filipino line', () => {
  for (const k of ['Your work so far', 'Learners', 'Tests made', 'Sheets checked']) assert.ok(FIL[k], k)
})
test('typedSlice: whole characters, safe at the ends', () => {
  assert.equal(typedSlice('Kasama Mo', 0), '')
  assert.equal(typedSlice('Kasama Mo', 6), 'Kasama')
  assert.equal(typedSlice('Kasama Mo', 99), 'Kasama Mo')
  assert.equal(typedSlice('teachers’ work', 9), 'teachers’')
  assert.equal(typedSlice('a😀b', 2), 'a😀')
  assert.equal(typedSlice(null, 3), '')
})

test('the About pop-up: every string has a Filipino line, every icon exists, and the trademark does not animate', () => {
  const src = readFileSync(new URL('../components/AboutDialog.jsx', import.meta.url), 'utf8')
  const lang = FIL
  const keys = [...src.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1].replace(/\\'/g, "'"))
  const verbText = [...src.matchAll(/^\s+\w+: '([^']+)',$/gm)].map((m) => m[1])
  assert.ok(keys.length >= 10 && verbText.length === 5)
  for (const k of [...keys, ...verbText]) assert.ok(lang[k] !== undefined, k)
  const icons = readFileSync(new URL('../components/Icons.jsx', import.meta.url), 'utf8')
  for (const n of ['megaphone', 'sparkles', 'heart']) assert.ok(new RegExp(`\\b${n}: '`).test(icons), n)
  const side = readFileSync(new URL('../components/Sidebar.jsx', import.meta.url), 'utf8')
  assert.ok(/motion="none"[^>]*kw-still/.test(side))
})

test('the About pop-up (S9): no scroll bar shown, every delay is set, all strings kept, reduced motion and print handled', () => {
  const jsx = readFileSync(new URL('../components/AboutDialog.jsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../components/aboutDialog.css', import.meta.url), 'utf8')
  assert.ok(/scrollbar-width:\s*none/.test(css) && /::-webkit-scrollbar\s*\{\s*display:\s*none/.test(css))
  assert.ok(/prefers-reduced-motion/.test(css) && /@media print/.test(css))
  // every element that animates through var(--d) is given one
  assert.ok((jsx.match(/style=\{d\(/g) || []).length >= 8)
  // the tagline is typed (and keeps its space), and the lockup plays its intro
  assert.ok(/useTypewriter\(BRAND\.tagline/.test(jsx) && /tw-ghost/.test(jsx) && /motion="intro"/.test(jsx))
  for (const k of ['Meet KATUWANG – Teacher’s Companion', 'That’s why KATUWANG is here to help!', 'Because every teacher deserves a reliable companion.']) assert.ok(FIL[k] !== undefined, k)
})

test('class record sheets (S10): the table has no height limit, so no inner vertical scroll bar', () => {
  const css = readFileSync(new URL('../pages/recordPage.css', import.meta.url), 'utf8')
  const rule = /\.ecr-wrap\s*\{([^}]*)\}/.exec(css)[1]
  assert.ok(!/max-height|height\s*:/.test(rule))
})
