// The School year box lists this school year up to 2029-2030, and every label passes the year rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import { schoolYearChoices } from '../lib/school.js'
import { labelProblem } from '../lib/years.js'

test('from this school year to 2029-2030', () => {
  assert.deepEqual(schoolYearChoices(new Date(2026, 11, 5)), ['2026-2027', '2027-2028', '2028-2029', '2029-2030'])
  assert.deepEqual(schoolYearChoices(new Date(2026, 2, 1)), ['2025-2026', '2026-2027', '2027-2028', '2028-2029', '2029-2030'])
})
test('later than 2030 it still offers this year and next', () => {
  const list = schoolYearChoices(new Date(2031, 8, 1))
  assert.equal(list[0], '2031-2032'); assert.equal(list.length, 2)
})
test('every label is accepted by the year rules', () => {
  for (const y of schoolYearChoices(new Date(2026, 11, 5))) assert.equal(labelProblem(y), null)
})
