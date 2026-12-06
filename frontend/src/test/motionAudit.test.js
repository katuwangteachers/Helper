// brandtheme S6: audit of every CSS file. Motion rules that must hold for the whole app.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const files = []
;(function walk(d) {
  for (const n of readdirSync(d)) {
    if (n === 'node_modules' || n === 'test') continue
    const p = join(d, n)
    if (statSync(p).isDirectory()) walk(p)
    else if (n.endsWith('.css')) files.push(p)
  }
})(root)
const css = files.map((f) => ({ f, s: readFileSync(f, 'utf8') }))

// the body of a block that starts at the "{" at index i
const block = (s, i) => { let d = 0; for (let k = i; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && --d === 0) return s.slice(i + 1, k) } return s.slice(i + 1) }

test('keyframes only animate cheap properties', () => {
  const ok = new Set(['transform', 'opacity', 'stroke-dashoffset', 'clip-path', 'background-position', 'filter'])
  const bad = []
  for (const { f, s } of css) {
    if (/picker[\\/](pick[\\/]recitation|group[\\/]groupDeal)\.css$/.test(f)) continue // the Random Picker skins are copied from the reference design as they are (S19, S20)
    for (const m of s.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
      const body = block(s, m.index + m[0].length - 1)
      for (const p of body.matchAll(/([a-z-]+)\s*:/g)) if (!ok.has(p[1])) bad.push(`${f.split('src')[1]} ${m[1]}: ${p[1]}`)
    }
  }
  assert.deepEqual(bad, [])
})

test('every CSS file that animates also handles prefers-reduced-motion and print', () => {
  const missing = []
  for (const { f, s } of css) {
    if (!/animation\s*:/.test(s.replace(/@media[^{]*(prefers-reduced-motion|print)[^{]*\{[^]*$/g, ''))) continue
    if (!/prefers-reduced-motion/.test(s)) missing.push(`${f.split('src')[1]}: reduced motion`)
    if (!/@media print/.test(s) && !/animation\s*:\s*none/.test(s)) missing.push(`${f.split('src')[1]}: print`)
  }
  assert.deepEqual(missing, [])
})

test('infinite animations are switched off for reduced motion in the same file', () => {
  const missing = []
  for (const { f, s } of css) {
    const infinite = [...s.matchAll(/animation\s*:[^;}]*infinite/g)].length
    if (!infinite) continue
    const rm = [...s.matchAll(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g)].map((m) => block(s, m.index + m[0].length - 1)).join('\n')
    if (!/animation\s*:\s*none|animation-play-state|display\s*:\s*none/.test(rm)) missing.push(f.split('src')[1])
  }
  assert.deepEqual(missing, [])
})

test('motion tokens are used for new hover and tab motion, not fixed times', () => {
  const s = css.find((c) => c.f.endsWith('styles.css')).s
  const tail = s.slice(s.indexOf('brandtheme S4'))
  for (const m of tail.matchAll(/transition\s*:\s*([^;]+);/g)) assert.ok(/var\(--dur/.test(m[1]) || /\.7s/.test(m[1]) || /^none/.test(m[1].trim()), m[1])
})
