import { test } from 'node:test'
import assert from 'node:assert/strict'
import { packUnits } from '../lib/printPages.js'

const rows = (n, h = 10, table = 0) => Array.from({ length: n }, () => ({ kind: 'row', table, h }))
const head = (h = 30, table = 0) => ({ kind: 'head', table, h })

test('everything that fits stays on one sheet', () => {
  const units = [{ kind: 'block', h: 50 }, head(), ...rows(5)]
  assert.deepEqual(packUnits(units, 400), [{ units: [0, 1, 2, 3, 4, 5, 6], repeat: null }])
})

test('a long table continues on the next sheet with its headings drawn again', () => {
  const units = [head(30), ...rows(12)] // 150 tall
  const pages = packUnits(units, 80)
  assert.equal(pages.length, 3)
  assert.equal(pages[0].repeat, null)
  assert.equal(pages[1].repeat, 0)
  assert.equal(pages[2].repeat, 0)
  // 30 + 5 rows = 80; then 30 + 5 rows; then 30 + 2 rows
  assert.equal(pages[0].units.length, 6) // head + 5 rows
  assert.equal(pages[1].units.length, 5)
  assert.equal(pages[2].units.length, 2)
  assert.equal(pages.flatMap((p) => p.units).filter((i) => units[i].kind === 'row').length, 12) // no row lost, none twice
})

test('the headings are never left alone at the bottom of a sheet', () => {
  const units = [{ kind: 'block', h: 70 }, head(30), ...rows(3)]
  const pages = packUnits(units, 100) // block 70 + head 30 fits, but not head + the first row
  assert.deepEqual(pages[0].units, [0])
  assert.equal(pages[1].units[0], 1)
})

test('a MALE / FEMALE band row never ends a sheet', () => {
  const units = [head(10), ...rows(3), { kind: 'row', table: 0, h: 10, band: true }, ...rows(3)]
  const pages = packUnits(units, 50) // head + 3 rows + band = 50 fits, but the band alone would end the sheet
  const last = pages[0].units[pages[0].units.length - 1]
  assert.equal(units[last].band, undefined)
  assert.ok(units[pages[1].units[0]].band)
})

test('the signature block brings the last rows with it instead of standing alone', () => {
  const units = [head(10), ...rows(8), { kind: 'block', h: 40, keep: 'prev' }]
  const pages = packUnits(units, 100) // head + 8 rows = 90, the block (40) does not fit
  assert.equal(pages.length, 2)
  const second = pages[1].units
  assert.equal(second[second.length - 1], units.length - 1)
  assert.equal(second.filter((i) => units[i].kind === 'row').length, 2)
  assert.equal(pages[1].repeat, 0)
})

test('a unit taller than a sheet still gets its own sheet, with no endless empty sheets', () => {
  const pages = packUnits([{ kind: 'block', h: 500 }, ...rows(2)], 100)
  assert.equal(pages.length, 2)
  assert.deepEqual(pages[0].units, [0])
})

test('no units, no sheets', () => {
  assert.deepEqual(packUnits([], 100), [])
})

import { printMeta, levelOf } from '../lib/ecrSheet.js'

test('the printed header words follow the grade level, the term and the parts', () => {
  assert.equal(levelOf('9'), 'Junior High School')
  assert.equal(levelOf('12'), 'Senior High School')
  assert.equal(levelOf('K'), 'Elementary School')
  assert.equal(levelOf('1'), 'Elementary School')
  const m = printMeta({ grade: '9', classText: 'Grade 9 - Lawaan', subject: 'Mathematics', year: '2026-2027', teacher: 'Lucky Reyes', tab: '1' })
  assert.deepEqual(m, { level: 'Junior High School', term: 'FIRST TERM', classText: 'Grade 9 - Lawaan', subject: 'Mathematics', teacher: 'Lucky Reyes', year: '2026-2027' })
  assert.equal(printMeta({ grade: '9', tab: 'final' }).term, 'FINAL GRADES')
  assert.equal(printMeta({ grade: '1', tab: 'final', finalLabel: 'FINAL RATINGS' }).term, 'FINAL RATINGS')
  assert.equal(printMeta({ grade: '8', subject: 'MAPEH', tab: '2', parts: ['Music', 'Arts'] }).subject, 'MAPEH (average of Music, Arts)')
})
