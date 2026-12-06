// transitions: page, tab, theme and open-after-sign-in motion. Pure rules plus the css/wiring contract.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { circleRadius } from '../lib/themeSwap.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = rd('../transitions.css').replace(/\/\*[^]*?\*\//g, '')

test('the theme circle covers the whole window from any start point', () => {
  assert.equal(circleRadius(0, 0, 300, 400), 500)
  assert.equal(circleRadius(300, 400, 300, 400), 500)
  assert.ok(circleRadius(150, 200, 300, 400) >= 250)
  assert.ok(Math.abs(circleRadius(1840, 40, 1920, 1080) - Math.hypot(1840, 1040)) < 1e-9)
})

test('css: tokens only, keyframes move only transform and opacity, reduced motion and print switch it all off', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css))
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const i = css.indexOf('{', m.index); let d = 0, k = i; for (; k < css.length; k++) { if (css[k] === '{') d++; else if (css[k] === '}' && --d === 0) break }
    for (const p of css.slice(i + 1, k).matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(p[1]), `${m[1]}: ${p[1]}`)
  }
  assert.match(css, /prefers-reduced-motion: reduce\)[^]*\.page-swap[^]*animation: none !important/)
  assert.match(css, /@media print/)
  for (const m of css.matchAll(/animation:\s*tr-\w+\s+([\d.]+)s/g)) assert.ok(Number(m[1]) <= 0.6, `${m[0]} is too slow for a page change`)
})

test('a page eases in without keeping a transform (backwards fill), and the key is the page so every move replays it', () => {
  assert.match(css, /\.page-swap \{ animation: tr-page [^;]*backwards;/)
  assert.match(rd('../App.jsx'), /<div className="page-swap" key=\{page === 'picker-groups' \? 'picker' : page\}>\{view\}<\/div>/) // Pick One and Make Groups share one page, so the list stays when you switch
})

test('the theme button goes through swapTheme, on the workspace and on the sign-in screens', () => {
  assert.match(rd('../App.jsx'), /swapTheme\(next, \(\) => \{ setTheme\(next\)/)
  assert.match(rd('../AuthGate.jsx'), /swapTheme\(next, \(\) => \{ writePref\('theme', next\); setTheme\(next\) \}/)
  const t = rd('../lib/themeSwap.js')
  assert.match(t, /startViewTransition/); assert.match(t, /prefersReducedMotion\(\)\) \{ set\(\); return \}/); assert.match(t, /theme-fade/)
})

test('the workspace opens with a slide-in side panel, a dropping top bar and a fade; the tab swap is one app-wide listener', () => {
  assert.match(css, /\.shell \{ animation: tr-open/); assert.match(css, /\.shell > \.sidebar \{ animation: tr-side/); assert.match(css, /\.topbar \{ animation: tr-top/)
  const h = rd('../components/useTabSwap.js')
  assert.match(h, /document\.addEventListener\('click'/); assert.match(h, /removeEventListener\('click'/); assert.match(h, /prefersReducedMotion\(\)\) return undefined/)
  assert.ok(!/setState|useState|fetch|localStorage/.test(h))
  assert.match(rd('../App.jsx'), /useTabSwap\(\)/); assert.match(rd('../main.jsx'), /transitions\.css/)
})
