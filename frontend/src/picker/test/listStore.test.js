import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MAX_CHARS, MAX_LISTS, MAX_NAME, addList, cleanList, cleanLists, emptyLists, fits, itemsToSaved, listItems, removeList, updateList } from '../lists/store.js'
import { MAX_ITEMS, makeItems, toggleItem } from '../lists/items.js'

const ids = () => { let n = 0; return () => `l_t${++n}` }
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('cleanLists never throws on bad data', () => {
  for (const bad of [null, undefined, 5, 'x', [], {}, { lists: 'no' }, { lists: [null, 3, {}, { name: '' }] }]) assert.deepEqual(cleanLists(bad), emptyLists())
})
test('cleanList trims, cuts, keeps valid off positions only, phone is strictly true', () => {
  const l = cleanList({ id: 'bad id', name: '  My  list ', texts: [' a ', '', 'b', 'c'], off: [1, 1, 7, -1, 'x', 0.5, 2], phone: 'yes' }, ids())
  assert.equal(l.id, 'l_t1'); assert.equal(l.name, 'My list')
  assert.deepEqual(l.texts, ['a', 'b', 'c']); assert.deepEqual(l.off, [1, 2]); assert.equal(l.phone, false)
  assert.equal(cleanList({ name: 'x'.repeat(200), texts: ['a'] }).name.length, MAX_NAME)
  assert.equal(cleanList({ name: 'x', texts: Array(MAX_ITEMS + 9).fill('a') }).texts.length, MAX_ITEMS)
})
test('cleanLists caps at MAX_LISTS and makes ids unique', () => {
  const many = Array.from({ length: MAX_LISTS + 4 }, (_, i) => ({ id: 'l_same', name: `L${i}`, texts: ['a'] }))
  const r = cleanLists({ lists: many })
  assert.equal(r.lists.length, MAX_LISTS); assert.equal(new Set(r.lists.map((l) => l.id)).size, MAX_LISTS)
})
test('addList: plain errors, limit, success', () => {
  let d = emptyLists(); const mk = ids()
  assert.match(addList(d, { name: '', texts: ['a'] }, mk).error, /name/)
  assert.match(addList(d, { name: 'N', texts: [] }, mk).error, /items/)
  const r = addList(d, { name: 'Prizes', texts: ['pen', 'ink'], off: [1] }, mk)
  assert.equal(r.data.lists.length, 1); assert.deepEqual(r.data.lists[0].off, [1])
  d = { v: 1, lists: Array.from({ length: MAX_LISTS }, (_, i) => cleanList({ name: `L${i}`, texts: ['a'] })) }
  assert.match(addList(d, { name: 'X', texts: ['a'] }).error, /30/)
})
test('updateList and removeList; unknown id is a plain error', () => {
  const d = addList(emptyLists(), { name: 'A', texts: ['1', '2'] }, ids()).data
  const id = d.lists[0].id
  const u = updateList(d, id, { name: 'B', texts: ['x'] })
  assert.equal(u.data.lists[0].name, 'B'); assert.equal(u.data.lists[0].id, id)
  assert.ok(updateList(d, 'l_nope', { name: 'B' }).error)
  assert.match(updateList(d, id, { texts: [] }).error, /item/)
  assert.deepEqual(removeList(u.data, id).lists, []); assert.equal(d.lists.length, 1)
})
test('a list that would pass the server limit is refused, not cut', () => {
  const big = Array.from({ length: MAX_ITEMS }, (_, i) => `${i}`.padEnd(60, 'x'))
  let d = emptyLists(); let err = ''
  for (let i = 0; i < MAX_LISTS && !err; i++) { const r = addList(d, { name: `L${i}`, texts: big }); if (r.error) err = r.error; else d = r.data }
  assert.ok(fits(d)); assert.ok(JSON.stringify(d).length <= MAX_CHARS)
  assert.ok(err === '' || /full/.test(err))
})
test('saved list <-> items keeps the switched-off ones', () => {
  const d = addList(emptyLists(), { name: 'A', texts: ['a', 'b', 'c'], off: [1] }, ids()).data
  const items = listItems(d.lists[0])
  assert.deepEqual(items.map((i) => i.on), [true, false, true])
  assert.deepEqual(itemsToSaved(toggleItem(items, 'i3')), { texts: ['a', 'b', 'c'], off: [1, 2] })
  assert.deepEqual(itemsToSaved(makeItems(['q']).items), { texts: ['q'], off: [] })
})
test('the key is on the whitelist on both sides', () => {
  assert.match(read('db/db.js'), /'legalAccepted', 'pickerLists'\]/)
  assert.match(read('picker/lists/store.js'), /LISTS_KEY = 'pickerLists'/)
})
