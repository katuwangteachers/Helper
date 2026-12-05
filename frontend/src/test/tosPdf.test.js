import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gridFromItems } from '../lib/tosPdf.js'
import { detectColumns, buildTos, readTosFile } from '../lib/tos.js'

const it = (str, x, y, w = str.length * 5) => ({ str, x, y, w })

test('gridFromItems: lines become rows, wide gaps become cells, words in a cell stay together', () => {
  const g = gridFromItems([
    it('Competency', 40, 100), it('Item', 300, 100), it('Placement', 326, 100),
    it('Identifies', 40, 120), it('fractions', 93, 120), it('1-5', 300, 120),
    it('Adds', 40, 140), it('decimals', 63, 140), it('6-10', 300, 141),
  ])
  assert.deepEqual(g, [['Competency', 'Item Placement'], ['Identifies fractions', '1-5'], ['Adds decimals', '6-10']])
})

test('gridFromItems: a wrapped competency joins the line above; blank text is dropped', () => {
  const g = gridFromItems([
    it('Competency', 40, 100), it('Items', 300, 100),
    it('Solves problems that', 40, 120), it('11-15', 300, 120),
    it('involve money', 40, 134), it(' ', 200, 134),
  ])
  assert.deepEqual(g, [['Competency', 'Items'], ['Solves problems that involve money', '11-15']])
})

test('a PDF grid goes through the same column matching as Excel', () => {
  const g = gridFromItems([
    it('Learning Competency', 40, 100), it('Code', 220, 100), it('Item Placement', 300, 100),
    it('Identifies fractions', 40, 120), it('M3NS-Ic-1', 220, 120), it('1-5', 300, 120),
    it('Adds decimals', 40, 140), it('M3NS-Id-2', 220, 140), it('6-10', 300, 140),
  ])
  const d = detectColumns(g)
  const b = buildTos(g, { headerRow: d.headerRow, map: d.map, levelCols: d.levelCols })
  assert.equal(b.rows.length, 2)
  assert.equal(b.rows[0].items, '1-5')
  assert.equal(b.rows[1].code, 'M3NS-Id-2')
})

test('old .doc gives the save-as-docx message', async () => {
  await assert.rejects(() => readTosFile(new Uint8Array([0xd0, 0xcf, 1, 2]).buffer, 'tos.doc'), /Save the file as \.docx/)
})
