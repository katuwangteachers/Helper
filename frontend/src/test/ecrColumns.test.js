// ecrprev S8: the printed numeric term sheet has even raw-score columns and narrow Initial / Term grade columns.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gridWidths, RAW_MM, CALC_MM, GRADE_MM, DESC_MM } from '../lib/ecrSheet.js'

const head = [
  [{ t: 'No.', rs: 3 }, { t: 'Learner' }, { t: 'WW', cs: 8 }, { t: 'Initial grade', rs: 2 }, { t: 'Term grade', rs: 2 }, { t: 'Descriptor', rs: 2 }],
  [{ t: '1' }, { t: '2' }, { t: '3' }, { t: 'Total' }, { t: 'PS' }, { t: 'WS' }, { t: 'ST1' }, { t: 'TE' }],
  [{ t: 10 }, { t: 10 }, { t: 15 }, { t: 35 }, { t: 100 }, { t: '20%' }, { t: 25 }, { t: 50 }],
]

test('every raw score column has the same width, the calculated ones too', () => {
  const cols = gridWidths(head, 2 + 8 + 3)
  assert.equal(cols.length, 13)
  assert.deepEqual(cols.slice(2, 5).map((c) => c.mm), [RAW_MM, RAW_MM, RAW_MM])
  assert.deepEqual(cols.slice(5, 8).map((c) => c.mm), [CALC_MM, CALC_MM, CALC_MM])
  assert.deepEqual(cols.slice(8, 10).map((c) => c.mm), [RAW_MM, RAW_MM])
})

test('Initial grade and Term grade are narrow, the name column takes the rest', () => {
  const cols = gridWidths(head, 13)
  assert.deepEqual(cols.slice(10).map((c) => c.mm), [GRADE_MM, GRADE_MM, DESC_MM])
  assert.equal(cols[1].mm, 0)
  assert.ok(GRADE_MM <= 13)
})

test('a sheet that is not the numeric term sheet keeps automatic widths', () => {
  assert.equal(gridWidths([[{ t: 'No.' }, { t: 'Learner' }, { t: 'Rating' }]], 3), null)
})

test('the grid uses the fixed layout with a colgroup', () => {
  const src = readFileSync(new URL('../components/EcrPrint.jsx', import.meta.url), 'utf8')
  assert.match(src, /tableLayout: 'fixed'/); assert.match(src, /<colgroup>/)
})
