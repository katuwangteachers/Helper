import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ITEMS, MAX_ITEM_LEN, activeItems, cleanText, displayName, duplicateCount, learnerTexts, makeItems, numberTexts, parseLines, removeDuplicates, toggleItem } from '../lists/items.js'

test('cleanText squashes spaces and cuts long text', () => {
  assert.equal(cleanText('  Red   marker \t'), 'Red marker')
  assert.equal(cleanText('x'.repeat(100)).length, MAX_ITEM_LEN)
  assert.equal(cleanText(null), '')
})
test('parseLines drops empty lines, keeps same text twice', () => {
  assert.deepEqual(parseLines('A\n\n  B \r\nA\n'), ['A', 'B', 'A'])
})
test('makeItems gives stable ids, honours switched-off ids and the limit', () => {
  const { items, over } = makeItems(['a', 'b', 'c'], ['i2'])
  assert.deepEqual(items.map((i) => [i.id, i.on]), [['i1', true], ['i2', false], ['i3', true]])
  assert.equal(over, false)
  const big = makeItems(Array.from({ length: MAX_ITEMS + 5 }, (_, i) => `n${i}`))
  assert.equal(big.items.length, MAX_ITEMS); assert.equal(big.over, true)
})
test('duplicates: case-insensitive, first one stays', () => {
  const { items } = makeItems(['Pen', 'pen', 'Ink'])
  assert.equal(duplicateCount(items), 1)
  const r = removeDuplicates(items)
  assert.deepEqual(r.items.map((i) => i.text), ['Pen', 'Ink']); assert.equal(r.removed, 1)
})
test('toggle and activeItems', () => {
  let { items } = makeItems(['a', 'b'])
  items = toggleItem(items, 'i1')
  assert.deepEqual(activeItems(items).map((i) => i.text), ['b'])
  assert.equal(toggleItem(items, 'zz').length, 2)
})
test('numberTexts: either order, limit, bad input', () => {
  assert.deepEqual(numberTexts(1, 3).texts, ['1', '2', '3'])
  assert.deepEqual(numberTexts(3, 1).texts, ['1', '2', '3'])
  assert.equal(numberTexts(1, MAX_ITEMS + 1).texts.length, 0)
  assert.ok(numberTexts('x', 3).error)
})
test('displayName is First Last, middle initial optional', () => {
  const l = { firstName: ' Ana  Marie', middleName: 'santos', lastName: 'Reyes' }
  assert.equal(displayName(l), 'Ana Marie Reyes')
  assert.equal(displayName(l, { middle: true }), 'Ana Marie S. Reyes')
  assert.equal(displayName({ firstName: 'Bo' }), 'Bo')
  assert.deepEqual(learnerTexts([l, {}]), ['Ana Marie Reyes'])
})
