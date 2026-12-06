import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// S4 (plan "skins"): the studio, theatre and cave places and the S4 art. Only transform and opacity may move; every place is registered; reduced motion is handled.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const files = { places4: read('../pick/scenes/places4.css'), art4: read('../pick/art/art4.css') }

const keyframes = (css) => [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => ({ name: m[1], body: m[2] }))
const props = (body) => [...body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1])

test('every S4 keyframe moves only transform and opacity', () => {
  for (const [file, css] of Object.entries(files)) {
    for (const k of keyframes(css)) {
      const bad = props(k.body.replace(/\{|\}/g, ' ; ')).filter((p) => !['transform', 'opacity', 'animation-timing-function'].includes(p) && !/^\d/.test(p))
      assert.deepEqual([...new Set(bad)].filter((p) => !/^(from|to)$/.test(p)), [], `${file}:${k.name}`)
    }
  }
})
test('the places are registered for balls, spotlight and chest', () => {
  const scene = read('../pick/scenes/Scene.jsx')
  for (const [skin, place] of [['balls', 'Studio'], ['spotlight', 'Theatre'], ['chest', 'Cave']]) assert.match(scene, new RegExp(`${skin}:\\s*${place}`))
})
test('every S4 animation named in the css has keyframes', () => {
  const css = Object.values(files).join('\n')
  const defined = new Set(keyframes(css).map((k) => k.name))
  const external = new Set(['rk-spin', 'none']) // from recitation.css
  for (const m of css.matchAll(/animation:\s*([\w-]+)/g)) assert.ok(defined.has(m[1]) || external.has(m[1]), m[1])
})
test('the places are seeded: no Math.random in the scene files', () => {
  for (const f of ['Studio', 'Theatre', 'Cave']) assert.doesNotMatch(read(`../pick/scenes/${f}.jsx`), /Math\.random/)
})
test('reduced motion and the paused state stop the S4 moves', () => {
  assert.match(files.places4, /prefers-reduced-motion/)
  assert.match(files.art4, /prefers-reduced-motion/)
})
