// lively H1: the Today card on Home: what it lists, when it stays quiet, and that it only reads.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BACKUP_STALE_DAYS, MAX_TEST_ITEMS, backupAge, fill, todayItems } from '../lib/today.js'
import { FIL, translate } from '../lib/lang.js'
import { PAGES } from '../nav.js'

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const now = new Date(2026, 11, 2, 9, 0)
const dayAgo = (n) => new Date(now.getTime() - n * 86400000 - 3600000).toISOString()
const learner = (id, classId = 'c1', lrn = '123456789012') => ({ id, classId, lrn })
// a test with a key of 2 items; `done` = whether the key is finished
const mk = (id, { done = true, classId = 'c1', updated = '2026-12-01T00:00:00Z', title = id } = {}) =>
  ({ id, classId, title, updated, parts: [{ id: 'p', type: 'mc', count: 2, points: 1, choices: 4, tagStyle: 'letters' }], key: done ? ['A', 'B'] : ['A', ''] })
const rec = (testId, learnerId, status = 'ok') => ({ id: `sc_${testId}_${learnerId}`, testId, learnerId, status })
const ids = (r) => r.items.map((i) => i.id)

test('a brand new teacher (no data) sees nothing; the card stays out of the way', () => {
  const r = todayItems({ now }); assert.equal(r.hasData, false); assert.deepEqual(r.items, [])
})

test('all caught up: data, a recent backup, nothing waiting', () => {
  const r = todayItems({ learners: [learner('a')], tests: [mk('t1')], scores: [rec('t1', 'a')], backup: dayAgo(2), now })
  assert.equal(r.hasData, true); assert.deepEqual(r.items, [])
})

test('flagged sheets: counted, one button to Check', () => {
  const r = todayItems({ learners: [learner('a'), learner('b')], tests: [mk('t1')], scores: [rec('t1', 'a', 'check'), rec('t1', 'b', 'check')], backup: dayAgo(1), now })
  assert.deepEqual(r.items.map((i) => [i.id, i.page, i.n]), [['look', 'check', 2]])
})

test('papers with an unfinished key: counted per test, one button to Test; a draft test with no papers is not listed', () => {
  const r = todayItems({ learners: [learner('a')], tests: [mk('t1', { done: false }), mk('t2', { done: false })], scores: [rec('t1', 'a')], backup: dayAgo(1), now })
  assert.deepEqual(r.items.map((i) => [i.id, i.page, i.n]), [['nokey', 'test', 1]])
})

test('papers still to check: only for a test that has a finished key and has been started; shows the test name and who is missing', () => {
  const learners = ['a', 'b', 'c'].map((x) => learner(x))
  const r = todayItems({ learners, tests: [mk('t1', { title: 'Quiz 1' }), mk('t2', { title: 'Not started' })], scores: [rec('t1', 'a'), rec('t1', 'b', 'absent')], backup: dayAgo(1), now })
  assert.deepEqual(r.items.map((i) => [i.id, i.page, i.n, i.vars.test]), [['left-t1', 'check', 1, 'Quiz 1']])
})

test('an absent or excused mark counts as handled; learners of other classes do not count', () => {
  const learners = [learner('a'), learner('b', 'c2')]
  const r = todayItems({ learners, tests: [mk('t1')], scores: [rec('t1', 'a', 'absent')], backup: dayAgo(1), now })
  assert.deepEqual(r.items, [])
})

test(`at most ${MAX_TEST_ITEMS} tests are listed, the most recently edited first`, () => {
  const tests = ['t1', 't2', 't3', 't4', 't5'].map((id, i) => mk(id, { updated: `2026-12-0${i + 1}T00:00:00Z` }))
  const scores = tests.map((t) => rec(t.id, 'a'))
  const r = todayItems({ learners: [learner('a'), learner('b')], tests, scores, backup: dayAgo(1), now })
  assert.deepEqual(ids(r), ['left-t5', 'left-t4', 'left-t3'])
})

test('learners without an LRN: one item with the count, button to Classes', () => {
  const r = todayItems({ learners: [learner('a', 'c1', ''), learner('b'), learner('c', 'c2', '')], backup: dayAgo(1), now })
  assert.deepEqual(r.items.map((i) => [i.id, i.page, i.n]), [['lrn', 'class', 2]])
})

test('backup: none yet (with data) or 14 days and older; 13 days is fine; the button goes to Backup', () => {
  const base = { learners: [learner('a')], now }
  assert.deepEqual(todayItems({ ...base, backup: '' }).items.map((i) => [i.id, i.page, i.text]), [['backup', 'db-backup', 'No backup yet']])
  assert.deepEqual(todayItems({ ...base, backup: 'not a date' }).items.map((i) => i.id), ['backup'])
  assert.equal(BACKUP_STALE_DAYS, 14)
  assert.deepEqual(todayItems({ ...base, backup: dayAgo(13) }).items, [])
  const old = todayItems({ ...base, backup: dayAgo(14) }).items[0]
  assert.equal(old.page, 'db-backup'); assert.equal(old.vars.days, 14); assert.equal(fill(old.text, old.vars), 'Your last backup is 14 days old')
  assert.equal(backupAge(dayAgo(0), now), 0); assert.equal(backupAge('', now), null)
})

test('order is by urgency: flagged sheets, unfinished keys, papers left, LRN, backup', () => {
  const r = todayItems({
    learners: [learner('a', 'c1', ''), learner('b')], tests: [mk('t1'), mk('t2', { done: false })],
    scores: [rec('t1', 'a', 'check'), rec('t2', 'a')], backup: '', now,
  })
  assert.deepEqual(ids(r), ['look', 'nokey', 'left-t1', 'lrn', 'backup'])
})

test('every item sends to a page that exists', () => {
  const r = todayItems({ learners: [learner('a', 'c1', ''), learner('b')], tests: [mk('t1'), mk('t2', { done: false })], scores: [rec('t1', 'a', 'check'), rec('t2', 'a')], backup: '', now })
  for (const i of r.items) assert.ok(PAGES[i.page], i.page)
})

test('every text has a Filipino line, with the same placeholders', () => {
  const texts = ['Today', 'All caught up. Nothing is waiting.', 'Sheets that need your check', 'Tests with papers but an unfinished answer key', 'Papers still to check in {test}', 'Learners without an LRN', 'No backup yet', 'Your last backup is {days} days old']
  for (const k of texts) { assert.ok(FIL[k], k); assert.notEqual(translate('fil', k), k); assert.deepEqual((FIL[k].match(/\{\w+\}/g) || []).sort(), (k.match(/\{\w+\}/g) || []).sort(), k) }
  assert.equal(fill(translate('fil', 'Your last backup is {days} days old'), { days: 20 }), 'Ang huling backup mo ay 20 araw na')
})

test('the card only reads: four reads, no writes, no network, no timers; one button per item to onGo(page)', () => {
  const jsx = rd('../components/TodayCard.jsx'), lib = rd('../lib/today.js')
  assert.ok(!/\bput\(|remove\(|setMeta|fetch\(|localStorage|setTimeout|setInterval/.test(jsx + lib))
  assert.match(jsx, /Promise\.all\(\[getAll\('learners'\), getAll\('tests'\), getAll\('scores'\), lastBackup\(\)\]\)/)
  assert.match(jsx, /onClick=\{\(\) => onGo\(it\.page\)\}/); assert.match(jsx, /<button type="button" className="today-item"/)
  assert.match(jsx, /if \(!hasData\) return null/); assert.match(jsx, /if \(!data\) return null/)
  assert.match(jsx, /school\?\.teacherName/, 'the name only when one is saved')
})

test('Home shows it right after the numbers; the css is tokens only, no motion, not printed', () => {
  assert.match(rd('../pages/HomePage.jsx'), /<HomeStats \/>\n\s*<TodayCard school=\{school\} onGo=\{onGo\} \/>/)
  const css = rd('../components/todayCard.css').replace(/\/\*[^]*?\*\//g, '')
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css)); assert.ok(!/animation|transition|@keyframes/.test(css)); assert.match(css, /@media print/)
})
