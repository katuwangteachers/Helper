import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// S5 (plan "skins"): the fair place for Balloon pop. Only transform and opacity may move; registered; seeded; reduced motion handled.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const css = read('../pick/scenes/places5.css')
const keyframes = (c) => [...c.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => ({ name: m[1], body: m[2] }))
const props = (body) => [...body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])

test('every S5 keyframe moves only transform and opacity', () => {
  const ks = keyframes(css)
  assert.ok(ks.length >= 8)
  for (const k of ks) {
    const bad = props(k.body.replace(/\{|\}/g, ' ; ')).filter((p) => !['transform', 'opacity', 'animation-timing-function'].includes(p) && !/^\d/.test(p))
    assert.deepEqual([...new Set(bad)].filter((p) => !/^(from|to)$/.test(p)), [], k.name)
  }
})
test('the fair is registered for the balloon skin', () => {
  assert.match(read('../pick/scenes/Scene.jsx'), /balloon:\s*Fair/)
})
test('every S5 animation named in the css has keyframes', () => {
  const defined = new Set(keyframes(css).map((k) => k.name))
  for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) assert.ok(defined.has(m[1]) || m[1] === 'none', m[1])
})
test('the fair is seeded: no Math.random', () => {
  assert.doesNotMatch(read('../pick/scenes/Fair.jsx'), /Math\.random/)
})
test('reduced motion stops the S5 moves', () => {
  assert.match(css, /prefers-reduced-motion/)
})
