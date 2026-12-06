// S10: the lock is gone before the lid opens, and nothing comes out of the chest before the lid opens.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pick')
const art4 = fs.readFileSync(path.join(root, 'art/art4.css'), 'utf8')
const rec = fs.readFileSync(path.join(root, 'recitation.css'), 'utf8')
const num = (s, re) => { const m = s.match(re); assert.ok(m, String(re)); return parseFloat(m[1]) }

test('the lock animation ends before the lid starts, and the lid waits for it', () => {
  const lock = num(art4, /\.rk-chest\.is-win \.rk-lock \{ animation: ch-unlock calc\(([\d.]+)s/)
  const lid = num(art4, /\.rk-chest\.is-win \.rk-lid \{ transition-delay: calc\(([\d.]+)s/)
  assert.ok(lid >= lock, `lid ${lid}s must not start before the lock ends ${lock}s`)
})
test('coins, slip, glow and beam wait for the lid', () => {
  const lid = num(art4, /\.rk-chest\.is-win \.rk-lid \{ transition-delay: calc\(([\d.]+)s/)
  assert.ok(num(rec, /\.rk-coins i \{[^}]*animation: rk-coin-up calc\([\d.]+s \* var\(--k\)\) calc\(([\d.]+)s/) > lid)
  assert.ok(num(rec, /\.rk-scroll \{[^}]*transition: transform calc\([\d.]+s \* var\(--k\)\) calc\(([\d.]+)s/) > lid)
  assert.ok(num(rec, /\.rk-beam \{[^}]*transition: height calc\([\d.]+s \* var\(--k\)\) calc\(([\d.]+)s/) > lid)
  assert.ok(num(art4, /\.rk-inside \{[^}]*transition: opacity calc\([\d.]+s \* var\(--k\)\) calc\(([\d.]+)s/) > lid)
})
test('the lock ends invisible and uses only transform and opacity', () => {
  const kf = art4.match(/@keyframes ch-unlock \{[^\n]*\}/)[0]
  assert.ok(/100% \{ opacity: 0;/.test(kf))
  assert.ok(!/(left|top|width|height|margin)\s*:/.test(kf))
})
