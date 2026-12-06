import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { csvFirstColumn, decodeText, importFile, txtItems, xlsxFirstColumn } from '../lists/importList.js'

const file = (name, data) => ({ name, size: data.length, arrayBuffer: async () => (typeof data === 'string' ? new TextEncoder().encode(data) : data).buffer.slice(0) })

test('txt: one per line, blanks dropped', () => assert.deepEqual(txtItems('a\r\n\n  b  c \nd'), ['a', 'b c', 'd']))
test('csv: first column, quotes, header kept', () => {
  assert.deepEqual(csvFirstColumn('Name,Age\r\nAna,10\r\n"Cruz, Ben",11\r\n"say ""hi""",3\r\n'), ['Name', 'Ana', 'Cruz, Ben', 'say "hi"'])
})
test('csv: semicolon and tab, single column, BOM', () => {
  assert.deepEqual(csvFirstColumn('a;b\nc;d'), ['a', 'c'])
  assert.deepEqual(csvFirstColumn('a\tb\nc\td'), ['a', 'c'])
  assert.deepEqual(csvFirstColumn('\uFEFFx\ny\nz'), ['x', 'y', 'z'])
})
test('csv: quoted line break stays in one item; empty first cells skipped', () => {
  assert.deepEqual(csvFirstColumn('"a\nb",1\n,2\nc,3'), ['a b', 'c'])
})
test('decodeText: utf-8 BOM, utf-16, windows-1252 fallback', () => {
  assert.equal(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69])), 'hi')
  assert.equal(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0])), 'hi')
  assert.equal(decodeText(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9])), 'José')
})
test('xlsx: first sheet, column A only, shared strings, numbers, entities, blank rows', async () => {
  const bytes = new Uint8Array(readFileSync(fileURLToPath(new URL('./sample.xlsx', import.meta.url))))
  assert.deepEqual(await xlsxFirstColumn(bytes), ['Ana Cruz', 'Ben & Co', 'Cy <x>', 'Dee', 'Ed', '42', 'Ünï'])
})
test('importFile: wrong type, empty, too big, bad xlsx, cut at 500', async () => {
  assert.match((await importFile(file('a.pdf', 'x'))).error, /txt, .csv or .xlsx/)
  assert.match((await importFile(file('a.txt', '\n\n'))).error, /No items/)
  assert.match((await importFile({ name: 'a.txt', size: 6e6, arrayBuffer: async () => new ArrayBuffer(0) })).error, /too big/)
  assert.match((await importFile(file('a.xlsx', 'not a zip at all, really not, padding padding'))).error, /could not be read/)
  const big = Array.from({ length: 520 }, (_, i) => 'n' + i).join('\n')
  const r = await importFile(file('b.TXT', big))
  assert.equal(r.texts.length, 500); assert.equal(r.cut, true)
})
test('importFile: real xlsx through the File path', async () => {
  const data = new Uint8Array(readFileSync(fileURLToPath(new URL('./sample.xlsx', import.meta.url))))
  const r = await importFile(file('names.xlsx', data))
  assert.equal(r.error, ''); assert.equal(r.texts[0], 'Ana Cruz')
})
