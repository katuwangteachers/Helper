import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// S6 (plan "skins"): the pool and night-city places for the group skins. Only transform and opacity move; registered; seeded; reduced motion handled.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = read('../group/scenes/places6.css')
const keyframes = (c) => [...c.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => ({ name: m[1], body: m[2] }))
const props = (body) => [...body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])

test('every S6 keyframe moves only transform and opacity', () => {
  const ks = keyframes(css)
  assert.ok(ks.length >= 7)
  for (const k of ks) {
    const bad = props(k.body.replace(/\{|\}/g, ' ; ')).filter((p) => !['transform', 'opacity', 'animation-timing-function'].includes(p) && !/^\d/.test(p))
    assert.deepEqual([...new Set(bad)].filter((p) => !/^(from|to)$/.test(p)), [], k.name)
  }
})
test('pool and fireworks are registered and the group overlay hides the generic dots', () => {
  const scene = read('../pick/scenes/Scene.jsx')
  assert.match(scene, /pool:\s*Pool/); assert.match(scene, /fireworks:\s*Night/)
  assert.match(read('../group/GroupSkinOverlay.jsx'), /has-place/)
})
test('every S6 animation named in the css has keyframes', () => {
  const defined = new Set(keyframes(css).map((k) => k.name))
  for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) assert.ok(defined.has(m[1]) || m[1] === 'none', m[1])
})
test('the places are seeded: no Math.random', () => {
  for (const f of ['Pool', 'Night']) assert.doesNotMatch(read(`../group/scenes/${f}.jsx`), /Math\.random/)
})
test('the night moon uses the app sky maths', () => {
  assert.match(read('../group/scenes/Night.jsx'), /moonPhase/)
})
test('reduced motion stops the S6 moves', () => assert.match(css, /prefers-reduced-motion/))
