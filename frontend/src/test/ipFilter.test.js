import test from 'node:test'
import assert from 'node:assert/strict'
import { ipSplit, ipCounts, ipSuffix } from '../lib/ipFilter.js'

const list = [{ id: 'a', ethnicity: 'Ata-Manobo' }, { id: 'b', ethnicity: '' }, { id: 'c', ethnicity: 'IP' }, { id: 'd' }]
test('IP is any learner with an ethnicity; Non-IP is the rest; All is everyone', () => {
  assert.deepEqual(ipSplit(list, 'ip').map((l) => l.id), ['a', 'c'])
  assert.deepEqual(ipSplit(list, 'non').map((l) => l.id), ['b', 'd'])
  assert.equal(ipSplit(list, 'all').length, 4)
  assert.deepEqual(ipCounts(list), { all: 4, ip: 2, non: 2 })
  assert.deepEqual(['all', 'ip', 'non'].map(ipSuffix), ['', ' - IP', ' - Non-IP'])
})
