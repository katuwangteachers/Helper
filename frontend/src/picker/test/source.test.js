import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NUMBERS, QUICK, classKey, counts, defaultKey, emptyCtx, keyExists, resolveSource, savedKey, sourceItems, sourceOptions } from '../lists/source.js'
import { FIL } from '../../lib/lang.js'
import { PAGES, TOOLS, toolOf } from '../../nav.js'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const ctx = () => ({
  ...emptyCtx(),
  classes: [{ id: 'c1', grade: '7', section: 'Sampaguita' }, { id: 'c2', grade: '8', section: 'Rose' }],
  learners: [
    { id: 'a', classId: 'c1', lastName: 'Reyes', firstName: 'Ana' }, { id: 'b', classId: 'c1', lastName: 'Cruz', firstName: 'Ben' },
    { id: 'c', classId: 'c2', lastName: 'Diaz', firstName: 'Cora' },
  ],
  saved: { v: 1, lists: [{ id: 'l_x', name: 'Prizes', texts: ['pen', 'ink', 'pad'], off: [1], phone: false }] },
  quick: { text: 'a\n\nb\n', off: [] },
  numbers: { a: 3, b: 1 },
  classOff: { c1: [0, 9, -1] },
})

test('a class is read live, sorted by last name, shown First Last; off positions are checked', () => {
  const s = resolveSource(classKey('c1'), ctx())
  assert.deepEqual(s.texts, ['Ben Cruz', 'Ana Reyes']); assert.deepEqual(s.off, [0]); assert.equal(s.kind, 'class'); assert.equal(s.editable, false)
})
test('saved, quick, numbers', () => {
  assert.deepEqual(resolveSource(savedKey('l_x'), ctx()).off, [1])
  assert.deepEqual(resolveSource(QUICK, ctx()).texts, ['a', 'b'])
  assert.deepEqual(resolveSource(NUMBERS, ctx()).texts, ['1', '2', '3'])
  assert.ok(resolveSource(NUMBERS, { ...ctx(), numbers: { a: 'x', b: 2 } }).error)
})
test('an unknown or removed key falls back to the quick list, never throws', () => {
  for (const k of ['class:zz', 'saved:zz', 'nope', '', null, undefined, 5]) assert.equal(resolveSource(k, ctx()).kind, 'quick')
  assert.equal(keyExists('class:c2', ctx()), true); assert.equal(keyExists('class:zz', ctx()), false)
  assert.equal(keyExists('saved:l_x', ctx()), true); assert.equal(keyExists(NUMBERS, ctx()), true); assert.equal(keyExists(null, ctx()), false)
})
test('options come in groups with counts; empty groups are left out', () => {
  const g = sourceOptions(ctx())
  assert.deepEqual(g.map((x) => x.group), ['Classes', 'Saved lists', 'Other'])
  assert.deepEqual(g[0].options.map((o) => o.n), [2, 1]); assert.equal(g[1].options[0].n, 3)
  assert.deepEqual(sourceOptions(emptyCtx()).map((x) => x.group), ['Other'])
})
test('default key: first class, else first saved list, else quick', () => {
  assert.equal(defaultKey(ctx()), 'class:c1')
  assert.equal(defaultKey({ ...ctx(), classes: [] }), 'saved:l_x')
  assert.equal(defaultKey(emptyCtx()), QUICK)
})
test('sourceItems and counts honour switched-off positions', () => {
  const it = sourceItems(resolveSource(savedKey('l_x'), ctx())).items
  assert.deepEqual(counts(it), { total: 3, on: 2, off: 1 })
})
test('the Random Picker is wired: page, tool, icon, route, Filipino', () => {
  assert.ok(PAGES.picker); assert.ok(PAGES['picker-groups']); assert.equal(toolOf('picker').id, 'picker'); assert.equal(toolOf('picker-groups').id, 'picker')
  assert.deepEqual(TOOLS.find((t) => t.id === 'picker').steps, ['picker', 'picker-groups'])
  assert.equal(TOOLS.find((t) => t.id === 'picker').noStepBar, true)
  assert.equal((read('components/Icons.jsx').match(/^  picker: '/gm) || []).length, 2) // a line icon and its accent detail
  assert.match(read('App.jsx'), /page === 'picker' \|\| page === 'picker-groups'\) view = <PickerPage/)
  for (const s of [PAGES.picker.label, PAGES.picker.subtitle, PAGES['picker-groups'].label, PAGES['picker-groups'].subtitle, TOOLS.find((t) => t.id === 'picker').description]) assert.ok(FIL[s] !== undefined, s)
})
test('every text the page and editor ask for has a Filipino line', () => {
  const src = ['picker/PickerPage.jsx', 'picker/lists/ListEditor.jsx', 'picker/lists/ListChooser.jsx'].map(read).join('\n')
  const keys = [...src.matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  const more = [...src.matchAll(/fmt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1])
  const missing = [...new Set([...keys, ...more])].filter((k) => FIL[k] === undefined)
  assert.deepEqual(missing, [])
})

test('Free plan wiring: locked styles can be previewed but not picked, groups cannot be dealt', () => {
  const page = read('picker/PickerPage.jsx')
  assert.match(page, /canPick: pk\.canPick && pickSkinOpen\(lic, style\.skin\)/)
  assert.match(page, /canDeal: gr\.canDeal && premium/)
  assert.match(page, /pick: pkOpen, groups: grOpen/, 'the keys follow the same rules as the buttons')
  assert.match(read('picker/group/MakeGroups.jsx'), /disabled=\{locked \|\| !g\.canDeal\}/)
  assert.match(read('picker/pick/PickOne.jsx'), /disabled=\{!pk\.canPreview\}/, 'Preview stays open on Free')
})
