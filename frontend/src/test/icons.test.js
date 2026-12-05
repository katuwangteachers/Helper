// brandtheme S3: every icon name the app uses exists, every path is well formed, accents stay a detail of a real icon.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BRAND } from '../brand.js'

const root = new URL('..', import.meta.url).pathname
const iconsSrc = readFileSync(join(root, 'components/Icons.jsx'), 'utf8')
const table = (name) => {
  const m = new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\n\\}`).exec(iconsSrc)
  assert.ok(m, `${name} table not found`)
  return Function(`return {${m[1]}}`)()
}
const PATHS = table('PATHS'), ACCENT = table('ACCENT')

const files = []
const walk = (d) => { for (const f of readdirSync(d)) { if (f === 'test' || f === 'node_modules') continue; const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(jsx?|mjs)$/.test(f) && files.push(p) } }
walk(root)

test('every icon name used by the app exists', () => {
  const used = new Set(BRAND.verbs.map((v) => v.icon))
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/<Icon name=["']([a-z-]+)["']/g)) used.add(m[1])
    for (const m of src.matchAll(/\bicon: ?['"]([a-z-]+)['"]/g)) used.add(m[1])
  }
  assert.ok(used.size > 15)
  for (const n of used) assert.ok(PATHS[n], `icon "${n}" is used but missing from Icons.jsx`)
})

test('paths are well formed (only drawing commands and numbers)', () => {
  for (const [n, d] of [...Object.entries(PATHS), ...Object.entries(ACCENT)]) {
    assert.match(d, /^M[MmLlHhVvCcSsAaZz0-9.,\s-]*$/, `icon "${n}" has odd characters`)
    assert.ok(!/NaN|undefined/.test(d), n)
  }
})

test('an accent belongs to an icon that still has its main drawing', () => {
  for (const n of Object.keys(ACCENT)) { assert.ok(PATHS[n] && PATHS[n].length >= 7, `${n} lost its main path`); assert.ok(ACCENT[n].length > 4, `${n} accent is empty`) }
})
