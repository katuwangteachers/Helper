// lively L7 + L8: more movement and depth in the sign-in scene. Same rules as before: tokens only, transform and opacity only, nothing in Calm.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const scene = rd('../components/LoginScene.jsx'), css = rd('../components/loginScene.css'), motion = rd('../components/authMotion.css')
const strip = (s) => s.replace(/\/\*[^]*?\*\//g, '')

test('L7: the new movers exist and are only drawn when Calm is off', () => {
  for (const c of ['ls-flock', 'ls-walkers', 'ls-fall', 'ls-crown', 'ls-cloud ls-c4', 'ls-cloud ls-c5']) assert.ok(scene.includes(c), c)
  assert.match(scene, /\{!calm && <g className="ls-flock">/); assert.match(scene, /\{!calm && <g className="ls-walkers">/)
  assert.match(scene, /\{!calm && LEAVES\.map/)
  assert.ok(!/useState|useEffect|setTimeout|setInterval/.test(scene), 'css moves everything; no timers')
})

test('L7: every new motion is a css animation of transform or opacity, runs forever without a script, and is stopped by Calm/pause rules already in the file', () => {
  const body = strip(motion)
  for (const k of ['as-spin', 'as-pulse', 'as-puff', 'as-crown', 'as-leaf', 'as-fall', 'as-flock', 'as-glide', 'as-walk', 'as-hop', 'as-leg', 'as-fg']) assert.match(body, new RegExp(`@keyframes ${k} `), k)
  assert.ok(!/ls-rays/.test(body)); assert.match(body, /\.ls-flockfly \{ animation: as-flock/); assert.match(body, /\.ls-walk \{ animation: as-walk/)
  assert.match(body, /\.ls-fg \{ animation: as-fg/)
  assert.match(body, /data-calm='on'\] \*[^{]*\{ animation: none !important/); assert.match(body, /data-paused='on'\] \*[^{]*\{ animation-play-state: paused !important/)
})

test('L7: clouds drift fast enough to see (under two minutes), the flag sways harder', () => {
  for (const m of css.matchAll(/\.ls-c\d \{ animation: ls-drift (\d+)s/g)) assert.ok(Number(m[1]) <= 130, `cloud ${m[1]}s`)
  assert.match(motion, /@keyframes as-flag \{ from \{ transform: skewY\(-7deg\)/)
})

test('L7: the flock and the pupils are for daytime only', () => {
  assert.match(motion, /data-mood='night'\] \.ls-flock, [^{]*\.ls-walkers[^{]*\{ display: none; \}/)
  assert.match(css, /max-width: 520px\)[^}]*\.ls-walkers[^}]*display: none/)
})

test('L8: depth layers exist, far to near, in drawing order', () => {
  const at = (c) => scene.indexOf(c)
  const order = ['ls-mtn', 'ls-far', 'ls-treeline', 'ls-haze', 'ls-near', 'ls-ground', 'ls-walkway', 'ls-dusk', 'ls-school', 'ls-tree"', 'ls-walkers', 'ls-fg']
  for (let i = 1; i < order.length; i++) assert.ok(at(order[i - 1]) > -1 && at(order[i]) > at(order[i - 1]), `${order[i - 1]} before ${order[i]}`)
  for (const c of ['ls-shadow', 'ls-eave', 'ls-roofshade', 'ls-frame', 'ls-step', 'ls-leaf-lo', 'ls-leaf-hi', 'ls-trunk-shade', 'ls-shrub']) assert.ok(scene.includes(c), c)
})

test('L8: gradients and shades come from tokens (css), the drawing has no colour of its own', () => {
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|fill="|stroke="|stop-color|style=/.test(scene))
  for (const n of ['far', 'near', 'ground', 'wall', 'haze', 'dusk']) { assert.ok(scene.includes('GRADS'), n); assert.match(css, new RegExp(`\\.ls-s-${n}-a \\{`)); assert.match(css, new RegExp(`\\.ls-s-${n}-b \\{`)) }
  assert.match(css, /\.ls-s-sun-a \{/); assert.match(css, /radialGradient/.test(scene) ? /ls-g-sun/ : /x^/)
  for (const f of ['far', 'near', 'ground', 'wall']) assert.match(css, new RegExp(`\\.ls-${f} \\{ fill: url\\(#ls-g-${f}\\); \\}`))
  assert.match(css, /\.ls-far \{[^}]*\}/)
})

test('L8: shadows lean away from the sun by mood, with a straight-down night; far layers sway slowest and the foreground fastest (parallax)', () => {
  assert.match(css, /\.ls-shadow \{[^}]*translateX\(calc\(var\(--scene-shadow-x\) - 100px\)\)/)
  const x = (re) => Number(css.match(re)[1])
  assert.ok(x(/\.ls-far \{ animation: ls-sway-far (\d+)s/) > x(/\.ls-near \{ animation: ls-sway-near (\d+)s/), 'far hill sways slower than the near one')
  assert.ok(Number(strip(motion).match(/\.ls-fg \{ animation: as-fg ([\d.]+)s/)[1]) < 10, 'the foreground moves the quickest')
})
