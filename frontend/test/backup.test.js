import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  backupFileName, countRecords, parseBackup, buildSample, sampleIds, agoText, isEmptyData, BACKUP_VERSION,
} from '../src/lib/backup.js'
import { cleanClass, cleanLearner, learnerError } from '../src/lib/classes.js'

const snap = (data, extra = {}) => JSON.stringify({ app: 'katuwang', version: 1, savedAt: '2026-12-01T08:00:00.000Z', data, ...extra })

test('file name uses the local date and .katuwang', () => {
  assert.equal(backupFileName(new Date(2026, 11, 1)), 'katuwang-backup-2026-12-01.katuwang')
  assert.equal(backupFileName(new Date(2027, 0, 9)), 'katuwang-backup-2027-01-09.katuwang')
})

test('counts only the work stores and tolerates missing ones', () => {
  assert.deepEqual(countRecords({ classes: [{}, {}], learners: [{}] }), { classes: 2, learners: 1, tests: 0, scans: 0, scores: 0 })
  assert.deepEqual(countRecords(undefined), { classes: 0, learners: 0, tests: 0, scans: 0, scores: 0 })
  assert.equal(isEmptyData({ meta: [{ id: 'theme' }] }), true)
  assert.equal(isEmptyData({ profile: [{ id: 'school' }] }), false)
})

test('a good backup parses and is summarised', () => {
  const r = parseBackup(snap({
    profile: [{ id: 'school', schoolName: 'Rizal ES', schoolYear: '2026-2027' }],
    classes: [{ id: 'c1' }], learners: [{ id: 'l1' }, { id: 'l2' }],
  }))
  assert.equal(r.ok, true)
  assert.equal(r.summary.schoolName, 'Rizal ES')
  assert.equal(r.summary.counts.learners, 2)
  assert.equal(r.summary.savedAt, '2026-12-01T08:00:00.000Z')
})

test('a byte-order mark in front of the JSON is fine', () => {
  assert.equal(parseBackup('\uFEFF' + snap({})).ok, true)
})

test('bad files give a plain message', () => {
  assert.match(parseBackup('hello').error, /not a Katuwang backup/)
  assert.match(parseBackup('[]').error, /not a Katuwang backup/)
  assert.match(parseBackup('{"app":"other","data":{}}').error, /not a Katuwang backup/)
  assert.match(parseBackup('{"app":"katuwang"}').error, /no data/)
  assert.match(parseBackup(snap({ learners: 'x' })).error, /damaged \(learners\)/)
  assert.match(parseBackup(snap({ classes: [{ name: 'no id' }] })).error, /damaged \(classes\)/)
  assert.match(parseBackup(snap({}, { version: BACKUP_VERSION + 1 })).error, /newer Katuwang/)
})

test('sample class and learners are valid for the Classes page', () => {
  const s = buildSample('2026-2027')
  assert.equal(s.classes.length, 1)
  assert.equal(s.learners.length, 12)
  assert.equal(cleanClass(s.classes[0]).sample, true)
  const ids = new Set(s.learners.map((l) => l.id))
  assert.equal(ids.size, 12)
  assert.equal(new Set(s.learners.map((l) => l.lrn)).size, 12)
  for (const l of s.learners) {
    assert.equal(l.classId, s.classes[0].id)
    assert.equal(learnerError(l, s.learners.filter((o) => o !== l)), '')
    assert.equal(cleanLearner(l).lrn.length, 12)
  }
})

test('sampleIds finds the sample and nothing else', () => {
  const s = buildSample('2026-2027')
  const data = {
    classes: [...s.classes, { id: 'mine', schoolYear: '2026-2027' }],
    learners: [...s.learners, { id: 'l_mine', classId: 'mine' }],
    scores: [{ id: 'sc1', classId: s.classes[0].id }, { id: 'sc2', classId: 'mine' }],
  }
  const ids = sampleIds(data)
  assert.deepEqual(ids.classes, ['sample_class'])
  assert.equal(ids.learners.length, 12)
  assert.ok(!ids.learners.includes('l_mine'))
  assert.deepEqual(ids.scores, ['sc1'])
})

test('ago text', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  assert.equal(agoText('2026-12-10T01:00:00Z', now), 'today')
  assert.equal(agoText('2026-12-09T01:00:00Z', now), 'yesterday')
  assert.equal(agoText('2026-12-01T01:00:00Z', now), '9 days ago')
  assert.equal(agoText('', now), '')
})
