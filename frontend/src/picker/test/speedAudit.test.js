// S9: every animation and transition inside a skin or a scene must follow the speed setting (--k, or --ms which already holds it).
// A declaration that must stay fixed (page buttons, the roster bar tied to a 4 Hz tick) carries a /* fixed */ comment on its line.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SPEEDS, holdMs, speedFactor } from '../pick/skins.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const FILES = ['pick/recitation.css', 'pick/art/art.css', 'pick/art/art4.css', 'pick/scenes/places.css', 'pick/scenes/places3.css', 'pick/scenes/places4.css',
  'pick/scenes/places5.css', 'pick/scenes/scenes.css', 'pick/race.css', 'pick/raceCrowd.css', 'pick/raceHumor.css', 'group/groupDeal.css', 'group/scenes/places6.css']
const split = (s) => { const r = []; let d = 0; let c = ''; for (const ch of s) { if (ch === '(') d += 1; if (ch === ')') d -= 1; if (ch === ',' && !d) { r.push(c); c = '' } else c += ch } r.push(c); return r }

function unscaled(file) {
  const raw = fs.readFileSync(path.join(root, file), 'utf8')
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  const lines = raw.split('\n')
  const out = []
  const re = /(^|[;{\s])(animation|transition)\s*:\s*([^;}]*)/g
  let m
  while ((m = re.exec(css))) {
    const ln = css.slice(0, m.index).split('\n').length
    if (/\/\*\s*fixed\s*\*\//.test(lines[ln - 1])) continue
    const v = m[3].trim()
    if (/^(none|inherit|initial|unset)\b/.test(v)) continue
    for (const item of split(v)) if (!/var\(--k|var\(--ms/.test(item)) out.push(`${file}:${ln} ${m[2]}: ${item.trim()}`)
  }
  const long = /(?<![\w-])(animation|transition)-(duration|delay)\s*:\s*([^;}]*)/g
  while ((m = long.exec(css))) {
    const ln = css.slice(0, m.index).split('\n').length
    if (/\/\*\s*fixed\s*\*\//.test(lines[ln - 1]) || /!important/.test(m[3]) || /var\(--(k|ms)/.test(m[3]) || /^\s*inherit/.test(m[3])) continue
    out.push(`${file}:${ln} ${m[1]}-${m[2]}: ${m[3].trim()}`)
  }
  return out
}

test('a delay that comes from JS (--d, --dl) is scaled too', () => {
  const bad = []
  for (const f of FILES) {
    const css = fs.readFileSync(path.join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/(?<![\w-])(?:animation|transition)(?:-delay|-duration)?\s*:\s*([^;}]*)/g)) {
      if (/!important/.test(m[1])) continue
      if (/var\(--(d|dl)\)(?!\s*\*\s*var\(--k)/.test(m[1])) bad.push(`${f}: ${m[1].trim()}`)
    }
  }
  assert.deepEqual(bad, [])
})

test('every skin and scene animation or transition follows --k', () => {
  const bad = FILES.flatMap(unscaled)
  assert.deepEqual(bad, [], `these ignore the speed setting:\n${bad.join('\n')}`)
})

test('speed table: factor, hold and play time agree', () => {
  assert.deepEqual(SPEEDS.map((s) => s.factor), [1.5, 1, 0.65])
  assert.deepEqual(SPEEDS.map((s) => s.hold), [4000, 3200, 2600])
  assert.ok(SPEEDS.every((s) => s.hold >= 2600), 'a name must stay readable')
  assert.equal(holdMs('slow'), 4000); assert.equal(holdMs('zzz'), 3200)
  assert.ok(speedFactor('slow') > speedFactor('normal') && speedFactor('normal') > speedFactor('fast'))
})

test('the overlay uses the speed hold, not a fixed one', () => {
  const src = fs.readFileSync(path.join(root, 'pick/SkinOverlay.jsx'), 'utf8')
  assert.ok(/holdMs\(play\.speed\)/.test(src)); assert.ok(!/setTimeout\(finish, REVEAL_MS\)/.test(src))
})
