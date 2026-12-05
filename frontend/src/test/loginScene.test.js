// lively L3: the sign-in scenery. Palettes per mood and theme, readable clock text on every sky, decoration only, size budget.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = rd('../components/loginScene.css')
const scene = rd('../components/LoginScene.jsx')

// ---- read the palette blocks: selector -> { token: value }
const blocks = {}
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const sel = m[1].replace(/\/\*[^]*?\*\//g, '').trim()
  const toks = Object.fromEntries([...m[2].matchAll(/--(scene-[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]))
  if (Object.keys(toks).length) blocks[sel] = toks
}
const MOODS = ['dawn', 'day', 'golden', 'night']
const pal = {
  day: blocks['.auth-stage'],
  dawn: { ...blocks['.auth-stage'], ...blocks[".auth-stage[data-mood='dawn']"] },
  golden: { ...blocks['.auth-stage'], ...blocks[".auth-stage[data-mood='golden']"] },
  night: { ...blocks['.auth-stage'], ...blocks[".auth-stage[data-mood='night'],\n:root[data-theme='dark'] .auth-stage"] },
}
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

test('all four moods and the dark theme have a palette block', () => {
  assert.ok(blocks['.auth-stage'] && blocks[".auth-stage[data-mood='dawn']"] && blocks[".auth-stage[data-mood='golden']"])
  assert.ok(blocks[".auth-stage[data-mood='night'],\n:root[data-theme='dark'] .auth-stage"], 'dark theme must share the night palette')
})

test('every mood defines every token, as a plain hex colour or a plain number/size', () => {
  const names = Object.keys(blocks['.auth-stage']).sort()
  assert.ok(names.length >= 25)
  for (const mood of MOODS) {
    assert.deepEqual(Object.keys(pal[mood]).sort(), names, mood)
    for (const [k, v] of Object.entries(pal[mood])) assert.match(v, /^(#[0-9A-Fa-f]{6}|\.?\d+(\.\d+)?(px)?)$/, `${mood} --${k}: ${v}`)
  }
  for (const mood of ['dawn', 'golden', 'night']) for (const k of Object.keys(blocks[`.auth-stage[data-mood='${mood}']`] || blocks[".auth-stage[data-mood='night'],\n:root[data-theme='dark'] .auth-stage"])) assert.ok(names.includes(k), k)
})

test('clock text is readable on every sky (top and bottom of the gradient): name 4.5, soft 4.5, gold 4.5', () => {
  for (const mood of MOODS) for (const bg of ['scene-sky-top', 'scene-sky-bot']) for (const fg of ['scene-ink', 'scene-ink-soft', 'scene-accent']) {
    const r = ratio(pal[mood][fg], pal[mood][bg])
    assert.ok(r >= 4.5, `${mood}: --${fg} on --${bg} is ${r.toFixed(2)}`)
  }
})

test('night and golden light up the windows, day does not (window brighter than the wall only at night)', () => {
  assert.ok(lum(pal.night['scene-win']) > lum(pal.night['scene-wall']) + 0.3)
  assert.ok(lum(pal.day['scene-win']) < lum(pal.day['scene-wall']))
  assert.equal(pal.night['scene-sun-o'], '0'); assert.equal(pal.night['scene-moon-o'], '1'); assert.ok(Number(pal.night['scene-star-o']) > 0)
  for (const m of ['dawn', 'day', 'golden']) { assert.equal(pal[m]['scene-moon-o'], '0'); assert.equal(pal[m]['scene-star-o'], '0'); assert.equal(pal[m]['scene-sun-o'], '1') }
})

test('the drawing has every layer, all aria-hidden, and no colour of its own', () => {
  for (const c of ['ls-stars', 'ls-sun', 'ls-moon', 'ls-clouds', 'ls-far', 'ls-near', 'ls-ground', 'ls-school', 'ls-tree', 'ls-wall', 'ls-roof', 'ls-win', 'ls-door', 'ls-pole', 'ls-flag', 'ls-trunk', 'ls-leaf']) assert.ok(scene.includes(c), c)
  assert.match(scene, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/)
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|fill="|stroke="|style=/.test(scene), 'colours only from tokens, in the css')
  assert.ok(!/<text|<image|<a |href|tabIndex|onClick|fetch|setTimeout|setInterval/.test(scene), 'no text, images, links, scripts or timers')
  assert.ok(!/useState|useEffect/.test(scene), 'the scene is a pure drawing; the mood comes from the stage')
})

test('the css outside the palette blocks has no colour literal', () => {
  const rest = css.replace(/\/\*[^]*?\*\//g, '').replace(/\.auth-stage[^{]*\{[^}]*\}/g, '').replace(/:root\[data-theme='dark'\] \.auth-stage\s*\{[^}]*\}/g, '')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(rest))
})

test('only transform and opacity move; drift is slow; reduced motion and print stop it; the card never moves', () => {
  for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    const i = css.indexOf('{', m.index); let d = 0, k = i; for (; k < css.length; k++) { if (css[k] === '{') d++; else if (css[k] === '}' && --d === 0) break }
    for (const p of css.slice(i + 1, k).matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(p[1]), `${m[1]}: ${p[1]}`)
  }
  for (const m of css.matchAll(/animation:\s*[\w-]+\s+(\d+)s/g)) assert.ok(Number(m[1]) >= 60, `drift ${m[1]}s is too fast`)
  assert.match(css, /prefers-reduced-motion: reduce\)[^}]*animation: none/)
  assert.match(css, /@media print/)
  assert.match(css, /max-width: 520px\)[^}]*ls-school[^}]*display: none/)
  assert.ok(!/\.auth-card|\.auth-main/.test(css), 'the scene css never touches the card')
})

test('the stage hands the mood to the scene: data-mood from the sun (skyAt), scene inside an aria-hidden layer', () => {
  const stage = rd('../components/AuthStage.jsx')
  assert.match(stage, /data-mood=\{sky\.mood\}/); assert.match(stage, /style=\{skyVars\(sky\)\}/)
  assert.match(stage, /<div className="auth-scene" aria-hidden="true"><LoginScene[^>]*\/><\/div>/)
})

test('size budget: the whole sign-in extras stay small (weak PCs)', () => {
  const files = ['LoginScene.jsx', 'loginScene.css', 'LoginClock.jsx', 'loginClock.css', 'AuthStage.jsx', 'authStage.css', 'useMinuteClock.js'].map((f) => statSync(new URL(`../components/${f}`, import.meta.url)).size)
  const total = files.reduce((a, b) => a + b, 0) + statSync(new URL('../lib/clockText.js', import.meta.url)).size
  assert.ok(total < 40 * 1024, `sign-in extras are ${total} bytes`)
  assert.ok((scene.match(/<(circle|ellipse|rect|path|polygon)/g) || []).length < 110, 'few shapes (lively L9 added the lamps, fence, gate and school details; the loops count once)')
})
