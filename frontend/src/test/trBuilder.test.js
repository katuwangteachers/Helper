// builder S1: Test Results > Builder, the Correct responses table typed by hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fillGroup, fillCorrect, countsFor, LEVELS } from '../lib/trBuilderFill.js'
import { interpretation } from '../lib/trSheet.js'
import { recordColumns, recordFrequency } from '../lib/trBuilderRecord.js'
import { cleanRecord } from '../lib/ecr.js'
import { limitOf, freqUsed, capTyped, cleanCount, cleanHp, emptyBuild, cleanBuild, sumGroups, builderSheet, builderNotes, groupOf, BUILD_MAX, newBuildId, packBuild, unpackBuild, builderCompetencies } from '../lib/trBuilder.js'
import { PAGES, headOf } from '../nav.js'
import { FIL, makeT } from '../lib/lang.js'

const rd = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('typed counts are whole numbers from 0 to 9999, and an empty cell stays empty', () => {
  assert.equal(cleanCount('12'), 12); assert.equal(cleanCount(' 7a '), 7); assert.equal(cleanCount(''), ''); assert.equal(cleanCount('x'), ''); assert.equal(cleanCount('123456'), 1234)
  assert.equal(cleanHp('50'), 50); assert.equal(cleanHp(500), BUILD_MAX); assert.equal(cleanHp(0), 1); assert.equal(cleanHp('abc'), 0)
})

test('the table is worked out like the Correct responses of a checked test', () => {
  const g = { freq: { 5: 2, 3: 1 }, correct: { 5: 3, 4: 2, 3: 1, 2: 0, 1: 0 } }
  const s = builderSheet(5, g)
  assert.equal(s.cases, 3); assert.equal(s.ladder.length, 6); assert.equal(s.ladder[0].score, 5)
  assert.deepEqual(s.totals, { f: 3, d: 13, e: 6 }); assert.equal(s.balanced, false)
  assert.equal(s.ladder[0].d, 10); assert.equal(s.ladder[0].pct, 100); assert.equal(s.ladder[0].text, 'MASTERED')
  assert.equal(s.stats.highest, 5); assert.equal(s.stats.lowest, 3); assert.equal(s.stats.mps, 86.67)
  const ok = builderSheet(2, { freq: { 2: 2, 1: 1 }, correct: { 2: 2, 1: 3 } }) // scores 2,2,1 = 5; item 2 right x2, item 1 right x3
  assert.equal(ok.balanced, true)
})

test('the Computation figures match the TR sheet (mean 35.42 of 50 items, 24 learners)', () => {
  const s = builderSheet(50, { freq: { 40: 8, 36: 4, 34: 9, 32: 1, 24: 2 }, correct: {} })
  assert.equal(s.cases, 24); assert.equal(s.stats.mean, 35.42); assert.equal(s.stats.sqrtMean, 5.95); assert.equal(s.stats.mps, 70.83)
  assert.equal(s.stats.aboveMean, 50); assert.equal(s.stats.tabulatedMean, 85.42)
  assert.deepEqual(s.bands.map((x) => [x.from, x.to, x.pct]), [[38, 50, 33.33], [25, 37, 58.33], [0, 24, 8.33]])
  const none = builderSheet(50, { freq: {}, correct: {} }).stats
  assert.deepEqual([none.sqrtMean, none.aboveMean, none.tabulatedMean], [null, null, null])
})

test('nothing typed means no check and no mastery; a Correct bigger than the cases is flagged', () => {
  const s = builderSheet(10, { freq: {}, correct: {} })
  assert.equal(s.cases, 0); assert.equal(s.balanced, null); assert.equal(s.totals.e, null); assert.equal(s.stats.mps, null)
  const bad = builderSheet(3, { freq: { 3: 1 }, correct: { 3: 4 } })
  assert.deepEqual(bad.over, [3]); assert.equal(builderNotes(bad).length >= 1, true)
})

test('All learners adds IP and Non-IP; typing is only in IP or Non-IP', () => {
  const b = emptyBuild(4)
  b.ip.freq = { 4: 1 }; b.ip.correct = { 4: 1, 3: 1 }; b.non.freq = { 4: 2, 0: 1 }; b.non.correct = { 4: 2 }
  const all = groupOf(b, 'all')
  assert.deepEqual(all.freq, { 4: 3, 0: 1 }); assert.deepEqual(all.correct, { 4: 3, 3: 1 })
  assert.equal(groupOf(b, 'ip'), b.ip)
  assert.equal(builderSheet(4, all).cases, 4)
  assert.deepEqual(sumGroups({ freq: {}, correct: {} }, { freq: {}, correct: {} }, 4), { freq: {}, correct: {} })
})

test('cleanBuild drops scores above the highest possible and bad counts', () => {
  const c = cleanBuild({ id: 'x', name: '  A   test ', hp: 5, ip: { freq: { 9: 3, 4: '2', 0: 1 }, correct: { 0: 5, 5: 'z', 3: 2 } }, non: null })
  assert.equal(c.name, 'A test'); assert.deepEqual(c.ip.freq, { 4: 2, 0: 1 }); assert.deepEqual(c.ip.correct, { 3: 2 }); assert.deepEqual(c.non, { freq: {}, correct: {}, marks: {} })
})

test('the class counts are the limits: Freq. uses what is left, Correct never passes the group', () => {
  const counts = { ip: 3, non: 5 }
  assert.equal(limitOf(counts, 'ip'), 3); assert.equal(limitOf(counts, 'non'), 5); assert.equal(limitOf(counts, 'all'), 8); assert.equal(limitOf(null, 'ip'), null)
  const g = { freq: { 40: 2 }, correct: {} }
  assert.equal(freqUsed(g, 50), 2); assert.equal(freqUsed(g, 50, 40), 0)
  assert.deepEqual(capTyped('freq', 5, g, 50, 39, 3), { value: 1, capped: true, room: 1 }) // 3 IP learners, 2 already placed
  assert.deepEqual(capTyped('freq', 3, g, 50, 40, 3), { value: 3, capped: false }) // retyping the same row frees its own count
  assert.deepEqual(capTyped('freq', 1, g, 50, 39, 3), { value: 1, capped: false })
  assert.equal(capTyped('correct', 9, g, 50, 12, 3).value, 3)
  assert.equal(capTyped('freq', 9, g, 50, 12, null).value, 9) // no class: no limit
  assert.equal(capTyped('freq', '', g, 50, 12, 3).value, '')
  assert.equal(cleanBuild({ classId: 'c1', hp: 5 }).classId, 'c1')
})

test('the Builder has its page, its link on Test Results, and Filipino', () => {
  assert.ok(PAGES['report-builder'])
  assert.equal(headOf('report-builder').crumbs[1].go, 'report-saved')
  assert.equal(makeT('fil')(PAGES['report-builder'].label), 'Tagabuo')
  assert.match(rd('pages/SavedResultsPage.jsx'), /onGo\('report-builder'\)/)
  assert.match(rd('pages/ReportsPage.jsx'), /<BuilderPage \{\.\.\.props\} \/>/)
  assert.match(rd('App.jsx'), /page === 'report-builder'/)
  const english = new Set(['Mastered', 'Nearly mastered', 'Not mastered']) // level names stay English, like the other result pages
  for (const k of [...rd('pages/BuilderPage.jsx').matchAll(/\btr\('((?:[^'\\]|\\.)*)'\)/g)].map((m) => m[1].replace(/\\'/g, "'"))) if (!english.has(k)) assert.notEqual(FIL[k], undefined, k)
})

test('the Totals match chip has room under the table', () => {
  const css = rd('pages/resultsCompact.css')
  assert.match(css, /\.rs-split ~ \.chip[^{]*\{\s*margin: 14px 0 6px/)
})

const seeded = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

test('countsFor gives the Correct numbers of a level by the rule of the table', () => {
  const n = 8
  for (const lv of LEVELS) { const c = countsFor(lv, n); assert.ok(c.length > 0); for (const e of c) assert.equal(interpretation(Math.round((e / n) * 10000) / 100), lv) }
  assert.deepEqual(countsFor('MASTERED', 8), [6, 7, 8]) // 6/8 = 75% is above 74, so it is Mastered too
})

test('fillGroup: every row lands in its level, the learners add up, and Score x Freq. equals the total Correct', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const hp = 20, n = 24, marks = {}
    for (let i = 1; i <= hp; i++) marks[i] = LEVELS[(i + seed) % 3]
    const r = fillGroup({ hp, n, marks, rng: seeded(seed) })
    const cases = Object.values(r.freq).reduce((a, b) => a + b, 0)
    assert.equal(cases, n)
    const d = Object.entries(r.freq).reduce((a, [s, f]) => a + Number(s) * f, 0), e = Object.values(r.correct).reduce((a, b) => a + b, 0)
    assert.equal(d, e)
    for (let i = 1; i <= hp; i++) assert.equal(interpretation(Math.round((r.correct[i] / n) * 10000) / 100), marks[i], `item ${i}`)
    for (const s of Object.keys(r.freq)) assert.ok(Number(s) >= 0 && Number(s) <= hp)
  }
})

test('fillGroup keeps a typed Correct when its row has no level, gives unset rows a level, and handles tiny or empty groups', () => {
  const r = fillGroup({ hp: 5, n: 10, marks: { 1: 'MASTERED' }, correct: { 2: 4 }, rng: seeded(3) })
  assert.equal(r.correct[2], 4); assert.ok(r.correct[1] >= 8); assert.equal(Object.keys(r.correct).length, 5)
  assert.equal(fillGroup({ hp: 5, n: 0 }), null)
  const one = fillGroup({ hp: 4, n: 1, marks: { 1: 'NEARLY MASTERED', 2: 'MASTERED', 3: 'NOT MASTERED' }, rng: seeded(9) }) // 1 learner: 0% or 100% only
  assert.equal(Object.values(one.freq).reduce((a, b) => a + b, 0), 1)
  assert.ok(Object.values(one.correct).every((e) => e === 0 || e === 1))
  const a = fillGroup({ hp: 10, n: 12, marks: {}, rng: seeded(1) }), b = fillGroup({ hp: 10, n: 12, marks: {}, rng: seeded(2) })
  assert.notDeepEqual(a.correct, b.correct) // another draw gives other numbers
})

test('levels are kept with the build and the page offers them', () => {
  const c = cleanBuild({ hp: 5, ip: { marks: { 1: 'MASTERED', 2: 'x', 9: 'MASTERED', 0: 'MASTERED' } } })
  assert.deepEqual(c.ip.marks, { 1: 'MASTERED' }); assert.deepEqual(c.non.marks, {})
  const src = rd('pages/BuilderPage.jsx')
  assert.match(src, /fillGroup\(\{ hp: b\.hp, n: fillN/)
  assert.match(src, /setMark\(r\.score, e\.target\.value\)/)
})

test('the database accepts the Builder keys, and the largest build fits one setting', () => {
  const db = rd('db/db.js')
  assert.match(db, /'resultsBuilds'/)
  const rule = new RegExp(db.match(/const BUILD_KEY = \/(.+)\/\r?\n/)[1])
  for (let i = 0; i < 20; i++) assert.ok(rule.test(`resultsBuild_${newBuildId()}`))
  assert.equal(rule.test('resultsBuild_../x'), false)
  const g = () => { const o = { freq: {}, correct: {}, marks: {} }; for (let s = 0; s <= BUILD_MAX; s++) { o.freq[s] = 9999; if (s) { o.correct[s] = 9999; o.marks[s] = 'NEARLY MASTERED' } } return o }
  const big = { id: newBuildId(), name: 'x'.repeat(120), classId: 'c'.repeat(40), hp: BUILD_MAX, ip: g(), non: g() }
  // the server measures Python's json.dumps, which puts a space after every ":" and ","
  assert.ok(JSON.stringify(packBuild(big), null, 1).replace(/\n\s*/g, ' ').length < 10_000)
  assert.deepEqual(unpackBuild(packBuild(big)), big)
})

test('Freq. comes from one class record column, split into IP and Non-IP', () => {
  const rec = cleanRecord({ subject: 'Mathematics', terms: { 1: { cols: { ww: [{ hps: 10, title: 'Quiz' }] }, scores: { a: { ww0: 8 }, b: { ww0: 8 }, c: { ww0: 6.5 } } } } }, { classId: 'c1', subject: 'Mathematics', grade: '9' })
  const cols = recordColumns(rec, '1', new Map())
  assert.deepEqual(cols.map((c) => [c.id, c.hps]), [['ww0', 10]])
  const learners = [{ id: 'a', ethnicity: 'Ayta' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  const f = recordFrequency({ rec, term: '1', column: cols[0], learners, testsById: new Map(), scoreBy: new Map() })
  assert.deepEqual([f.hp, f.ip, f.non, f.counted, f.left, f.rounded], [10, { 8: 1 }, { 8: 1, 7: 1 }, 3, 1, 1])
})

test('competencies of a build give the table of Competencies analysis, and stay with the build', () => {
  const sheet = builderSheet(4, { freq: { 4: 2, 2: 2 }, correct: { 1: 4, 2: 4, 3: 2, 4: 2 } })
  const cp = builderCompetencies(sheet, [{ name: 'Adds', items: '1-2' }, { name: 'Divides', items: '3, 4' }])
  assert.deepEqual(cp.rows.map((r) => [r.name, r.placement, r.totalScore, r.meanPct]), [['Adds', '1-2', 8, 100], ['Divides', '3-4', 4, 50]])
  assert.equal(cp.ready, true)
  const c = cleanBuild({ hp: 4, competencies: [{ name: 'Adds', items: '1-2' }], source: { subject: 'Math', term: '1', key: 'ww0' } })
  assert.equal(c.competencies[0].items, '1-2'); assert.equal(c.source.key, 'ww0'); assert.equal(cleanBuild({}).source, null)
  assert.doesNotMatch(rd('pages/BuilderPage.jsx'), /Saved on this device/)
})

test('with real Freq., only Correct is made: totals match, the numbers are possible, levels hold when they can', () => {
  const freq = { 11: 2, 15: 1, 16: 1, 18: 2 } // 6 learners of a 50 item test, total 89
  const total = 89
  for (let seed = 1; seed <= 40; seed++) {
    const marks = { 1: 'MASTERED', 2: 'MASTERED', 3: 'NEARLY MASTERED', 4: 'NOT MASTERED' }
    const r = fillCorrect({ hp: 50, freq, marks, rng: seeded(seed) })
    const e = Object.values(r.correct)
    assert.equal(e.reduce((a, b) => a + b, 0), total); assert.ok(e.every((x) => x >= 0 && x <= 6)); assert.equal(r.missed, 0)
    for (const [i, lv] of Object.entries(marks)) assert.equal(interpretation(Math.round((r.correct[i] / 6) * 10000) / 100), lv)
  }
  const all = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, 'MASTERED']))
  const hard = fillCorrect({ hp: 50, freq, marks: all, rng: seeded(5) }) // low scores cannot make every item Mastered
  assert.equal(Object.values(hard.correct).reduce((a, b) => a + b, 0), total); assert.ok(hard.missed > 0)
  const edge = fillCorrect({ hp: 4, freq: { 4: 1, 0: 1 }, marks: { 1: 'MASTERED' }, rng: seeded(2) }) // one learner got all, one got none: each item exactly 1
  assert.deepEqual(Object.values(edge.correct), [1, 1, 1, 1])
  assert.equal(fillCorrect({ hp: 5, freq: {} }), null)
})

import { builderPackage, builderEntry, BUILDER_TABS } from '../lib/trBuilderPackage.js'
test('S6: a build is a saved-package shape with three tabs, and the list entry carries its MPS', () => {
  const b = { id: 'bld_x', name: 'Quiz 1', hp: 10, classId: '', ip: { freq: { 10: 1, 5: 1 }, correct: {}, marks: {} }, non: { freq: { 8: 2 }, correct: {}, marks: {} }, competencies: [], source: null }
  const all = builderPackage(b, 'all')
  assert.equal(all.sheet.cases, 4)
  assert.equal(all.res.summary.n, 4)
  assert.equal(all.sheet.stats.mps, 77.5)
  assert.equal(builderPackage(b, 'ip').sheet.cases, 2)
  assert.deepEqual(BUILDER_TABS.map((t) => t.id), ['correct', 'mps', 'comps'])
  const e = builderEntry(b, new Date('2026-12-04T00:00:00Z'))
  assert.equal(e.kind, 'builder'); assert.equal(e.id, 'bld_x'); assert.equal(e.mps, 77.5); assert.equal(e.scored, 4)
  assert.equal(builderPackage({ ...b, ip: { freq: {}, correct: {}, marks: {} }, non: { freq: {}, correct: {}, marks: {} } }, 'all').sheet.cases, 0)
})

// ---- builder S7: a competency ranking shapes the rows with no level ----
import { planFor, rankable, orderFromPicks, rankHolds, HARD_N } from '../lib/trBuilderFill.js'
import { competencyRanking, hardCountOf } from '../lib/trCompetency.js'

const tenComps = () => Array.from({ length: 10 }, (_, k) => ({ id: `c${k}`, name: `Competency ${k + 1}`, code: `C${k + 1}`, level: '', items: `${k * 5 + 1}-${k * 5 + 5}` }))
const compMean = (correct, items) => items.reduce((a, i) => a + correct[i], 0) / items.length

test('orderFromPicks puts the hardest picks first and the easiest picks last', () => {
  const keys = ['a', 'b', 'c', 'd', 'e']
  assert.deepEqual(orderFromPicks(keys, ['d', 'b'], ['a']), ['d', 'b', 'c', 'e', 'a'])
  assert.deepEqual(orderFromPicks(keys, ['x'], []), keys) // an unknown key is ignored
  assert.equal(HARD_N, 3)
})

test('a plan gives every tagged item a target, harder competencies get lower ones, and the mean is the one asked for', () => {
  const comps = tenComps()
  const keys = rankable(50, comps).map((c) => c.key)
  assert.equal(keys.length, 10)
  const plan = planFor({ hp: 50, competencies: comps, order: [...keys].reverse(), hard: [], mps: 0.62 })
  assert.equal(Object.keys(plan.targets).length, 50)
  assert.ok(plan.targets[50] < plan.targets[1]) // the last competency is first in the reversed order: hardest
  const avg = Object.values(plan.targets).reduce((a, v) => a + v, 0) / 50
  assert.ok(Math.abs(avg - 0.62) < 0.03, `mean ${avg}`)
  assert.equal(plan.hard.length, 3)
  assert.deepEqual(plan.hard, plan.order.slice(0, 3)) // full ranking: the first 3 of the order are the hardest
  // a competency added after the ranking is placed in the middle, and a key that is gone is dropped
  const plus = planFor({ hp: 50, competencies: comps, order: ['gone', ...keys.slice(0, 9)], mps: 0.6 })
  assert.equal(plus.order.length, 10); assert.ok(!plus.order.includes('gone')); assert.equal(plus.order[4], keys[9])
})

test('fillGroup with a plan: the 3 hardest competencies come out lowest, the totals still match, and items outside any competency use the mean', () => {
  const comps = tenComps().slice(0, 9) // items 46-50 have no competency
  const found = rankable(50, comps), keys = found.map((c) => c.key)
  for (let seed = 1; seed <= 30; seed++) {
    const hard = [keys[7], keys[2], keys[5]]
    const plan = planFor({ hp: 50, competencies: comps, order: orderFromPicks(keys, hard, []), hard, rng: seeded(seed + 100) })
    const r = fillGroup({ hp: 50, n: 23, marks: {}, plan, rng: seeded(seed) })
    assert.equal(r.held, true)
    assert.equal(Object.values(r.freq).reduce((a, b) => a + b, 0), 23)
    assert.equal(Object.entries(r.freq).reduce((a, [s, f]) => a + Number(s) * f, 0), Object.values(r.correct).reduce((a, b) => a + b, 0))
    const m = found.map((c) => ({ key: c.key, m: compMean(r.correct, c.items) })).sort((a, b) => a.m - b.m)
    assert.deepEqual(new Set(m.slice(0, 3).map((x) => x.key)), new Set(hard))
    for (let i = 1; i <= 50; i++) assert.ok(r.correct[i] >= 0 && r.correct[i] <= 23)
    const mps = Object.values(r.correct).reduce((a, b) => a + b, 0) / (50 * 23)
    assert.ok(mps > 0.4 && mps < 0.8, `mps ${mps}`)
  }
})

test('fillGroup with a plan still obeys the levels the teacher set and the Correct the teacher typed', () => {
  const comps = tenComps(), keys = rankable(50, comps).map((c) => c.key)
  const plan = planFor({ hp: 50, competencies: comps, order: keys, hard: [], rng: seeded(4) })
  const r = fillGroup({ hp: 50, n: 20, marks: { 1: 'MASTERED', 2: 'NOT MASTERED' }, correct: { 3: 7 }, plan, rng: seeded(8) })
  assert.equal(interpretation(Math.round((r.correct[1] / 20) * 10000) / 100), 'MASTERED')
  assert.equal(interpretation(Math.round((r.correct[2] / 20) * 10000) / 100), 'NOT MASTERED')
  assert.equal(r.correct[3], 7)
})

test('when set levels make the ranking impossible, the fill still finishes and says the ranking did not hold', () => {
  const comps = tenComps(), found = rankable(50, comps), keys = found.map((c) => c.key)
  const marks = {}
  for (const i of found[0].items) marks[i] = 'MASTERED' // the competency asked to be the hardest is forced to Mastered
  const plan = planFor({ hp: 50, competencies: comps, order: keys, hard: [], rng: seeded(2) })
  const r = fillGroup({ hp: 50, n: 23, marks, plan, rng: seeded(3) })
  assert.equal(r.held, false); assert.equal(Object.keys(r.correct).length, 50)
})

test('fillCorrect with a plan keeps the totals of the real scores and the hardest competencies lowest', () => {
  const comps = tenComps(), found = rankable(50, comps), keys = found.map((c) => c.key)
  const freq = { 45: 2, 40: 4, 35: 5, 31: 4, 28: 4, 24: 3, 20: 2 } // 24 learners
  const n = 24, total = Object.entries(freq).reduce((a, [s, f]) => a + Number(s) * f, 0)
  const hard = [keys[9], keys[4], keys[0]]
  for (let seed = 1; seed <= 20; seed++) {
    const plan = planFor({ hp: 50, competencies: comps, order: orderFromPicks(keys, hard, []), hard, rng: seeded(seed) })
    const r = fillCorrect({ hp: 50, freq, marks: {}, plan, rng: seeded(seed + 7) })
    assert.equal(Object.values(r.correct).reduce((a, b) => a + b, 0), total)
    assert.ok(Object.values(r.correct).every((e) => e >= 0 && e <= n))
    assert.equal(r.held, true, `seed ${seed}`)
  }
})

test('competencyRanking lists the hardest first and flags the 3 hardest only when there are 4 or more', () => {
  const rows = [{ name: 'B', meanPct: 80 }, { name: 'A', meanPct: 30 }, { name: 'D', meanPct: 55 }, { name: 'C', meanPct: 40 }]
  const r = competencyRanking(rows)
  assert.deepEqual(r.map((x) => x.name), ['A', 'C', 'D', 'B']); assert.deepEqual(r.map((x) => x.hard), [true, true, true, false]); assert.equal(r[0].rank, 1)
  assert.equal(competencyRanking(rows.slice(0, 3)).some((x) => x.hard), false)
  assert.equal(hardCountOf(3), 0); assert.equal(hardCountOf(4), 3)
  assert.deepEqual(competencyRanking([]), [])
  assert.equal(rankHolds({ 1: 2, 2: 9 }, { groups: [{ key: 'a', items: [1] }, { key: 'b', items: [2] }], hard: ['a'] }), true)
})

// ---- builder S8: what the Builder knows about the learners ----
import { learnerAverages, standingRows, standingCounts, abilitiesFor, levelOfZ, groupMean } from '../lib/trBuilderLearners.js'
import * as ECR from '../lib/ecr.js'

test('learnerAverages uses the complete term grades of the class record and leaves out learners with none', () => {
  let r = ECR.cleanRecord(null, { classId: 'c1', subject: 'Mathematics', grade: '8' })
  r = ECR.setColumn(r, '1', 'ex', 0, { hps: 50 }).rec
  r = ECR.setColumn(r, '1', 'ww', 0, { hps: 20 }).rec
  r = ECR.setColumn(r, '1', 'pt', 0, { hps: 20 }).rec
  for (const [id, a] of [['a', 20], ['b', 10]]) { r = ECR.setScore(r, '1', id, 'ww0', String(a)); r = ECR.setScore(r, '1', id, 'pt0', String(a)) }
  r = ECR.setScore(r, '1', 'a', 'ex0', '50'); r = ECR.setScore(r, '1', 'b', 'ex0', '20')
  const L = ['a', 'b', 'c'].map((id) => ({ id, classId: 'c1' }))
  const avg = learnerAverages({ records: [r], learners: L, testsById: new Map(), scoreBy: new Map(), schoolYear: '2026-2027' })
  assert.ok(avg.a > avg.b && avg.b > 0); assert.equal(avg.c, null)
})

test('standing rows: from the class record by the group, a standing set by hand wins, and nobody is guessed without a record', () => {
  const L = Array.from({ length: 6 }, (_, i) => ({ id: `l${i}` }))
  const averages = { l0: 95, l1: 88, l2: 80, l3: 79, l4: 72, l5: null }
  const rows = standingRows({ learners: L, averages, overrides: {} })
  assert.equal(rows[0].level, 'STRONG'); assert.equal(rows[4].level, 'STRUGGLING'); assert.equal(rows[5].level, null)
  const set = standingRows({ learners: L, averages, overrides: { l0: 'STRUGGLING', l5: 'STRONG' } })
  assert.equal(set[0].level, 'STRUGGLING'); assert.equal(set[0].auto, 'STRONG'); assert.equal(set[5].level, 'STRONG')
  const c = standingCounts(rows); assert.equal(c.unknown, 1); assert.equal(c.STRONG + c.AVERAGE + c.STRUGGLING, 5)
  assert.equal(levelOfZ(null), null)
  assert.equal(standingRows({ learners: [{ id: 'x' }], averages: { x: 90 } })[0].level, null) // one learner alone has nobody to be compared with
})

test('fillGroup with learner abilities: strong learners score higher, and the totals still match', () => {
  const n = 12, L = Array.from({ length: n }, (_, i) => ({ id: `l${i}` }))
  const averages = Object.fromEntries(L.map((l, i) => [l.id, 96 - i * 3])) // l0 is the strongest
  let top = 0, bottom = 0, runs = 60
  for (let s = 1; s <= runs; s++) {
    const abilities = abilitiesFor({ learners: L, averages, n, rng: seeded(s) })
    const r = fillGroup({ hp: 40, n, marks: {}, abilities, rng: seeded(s + 500) })
    assert.equal(Object.values(r.freq).reduce((a, b) => a + b, 0), n)
    assert.equal(r.scores.reduce((a, b) => a + b, 0), Object.values(r.correct).reduce((a, b) => a + b, 0))
    top += r.scores.slice(0, 4).reduce((a, b) => a + b, 0); bottom += r.scores.slice(-4).reduce((a, b) => a + b, 0)
  }
  assert.ok(top / (runs * 4) > bottom / (runs * 4) + 3, `top ${top / (runs * 4)} bottom ${bottom / (runs * 4)}`)
})

test('abilities: one weight for each of n learners, a learner nobody knows is random, and another draw gives other weights', () => {
  const L = [{ id: 'a' }, { id: 'b' }]
  const w = abilitiesFor({ learners: L, averages: { a: 90, b: 70 }, n: 5, rng: seeded(1) })
  assert.equal(w.length, 5); assert.ok(w.every((x) => x > 0 && Number.isFinite(x)))
  assert.notDeepEqual(w, abilitiesFor({ learners: L, averages: { a: 90, b: 70 }, n: 5, rng: seeded(2) }))
  assert.equal(abilitiesFor({ learners: [], n: 0 }).length, 0)
  const r = fillGroup({ hp: 10, n: 4, marks: {}, abilities: [1, 1], rng: seeded(3) }) // wrong length: ignored, random weights
  assert.equal(r.scores.length, 4)
})

test('the page asks about the learners, passes their abilities to the fill, and keeps chips short', () => {
  const src = rd('pages/BuilderPage.jsx')
  assert.match(src, /abilities: abilitiesNow\(\)/)
  assert.match(src, /learnerAverages\(/)
  assert.match(src, /FillRankDialog/)
  assert.match(src, /const short = /)
  assert.match(rd('components/FillRankDialog.jsx'), /Use what the Builder knows about the learners/)
  assert.match(rd('pages/builderPage.css'), /\.bd-chip[^}]*text-overflow: ellipsis/)
})

test('standings set the level of the whole group: mostly struggling learners score low, mostly strong ones high', () => {
  const mk = (a, g, s) => [...Array(a).fill('AVERAGE'), ...Array(g).fill('STRONG'), ...Array(s).fill('STRUGGLING')]
  const run = (levels) => {
    const L = levels.map((_, i) => ({ id: `l${i}` })), overrides = Object.fromEntries(levels.map((v, i) => [`l${i}`, v]))
    let tot = 0
    for (let s = 1; s <= 30; s++) {
      const mean = groupMean({ learners: L, overrides })
      const r = fillGroup({ hp: 50, n: L.length, abilities: abilitiesFor({ learners: L, overrides, n: L.length, rng: seeded(s) }), mean, rng: seeded(s + 99) })
      tot += Object.entries(r.freq).reduce((a, [sc, f]) => a + sc * f, 0) / L.length / 50
    }
    return tot / 30
  }
  const weak = run(mk(9, 0, 14)), strong = run(mk(4, 14, 5))
  assert.ok(weak < 0.52, `weak class mean ${weak}`)
  assert.ok(strong > 0.62, `strong class mean ${strong}`)
})

test('a Builder result downloads as the Test result sheet workbook (no "Term undefined", every group)', async () => {
  const { trWorkbook } = await import('../lib/trXlsx.js')
  const { builderPackage } = await import('../lib/trBuilderPackage.js')
  const b = { hp: 10, ip: { freq: { 4: 1, 6: 2 }, correct: { 1: 3 } }, non: { freq: { 5: 3, 8: 2 }, correct: {} }, competencies: [] }
  for (const w of ['all', 'ip', 'non']) {
    const pkg = builderPackage(b, w)
    const bytes = trWorkbook({ sheet: pkg.sheet, school: { schoolName: 'X' }, test: { title: 'Math', subject: '', term: '', schoolYear: '2026-2027' }, cls: null, head: '' })
    assert.ok(bytes.length > 500)
  }
})

test('packageFromTemplate keeps only the asked extra sheets (the Builder has no names or answers) and no "Term undefined"', async () => {
  const { templateEdits } = await import('../lib/resultsTemplate.js')
  const { builderPackage } = await import('../lib/trBuilderPackage.js')
  const pkg = builderPackage({ hp: 10, ip: { freq: { 4: 1 }, correct: {} }, non: { freq: { 5: 3 }, correct: {} }, competencies: [] }, 'all')
  const e = templateEdits({ pkg, school: {}, test: { title: 'Math', subject: 'Mathematics', term: '' }, cls: null, head: '' })
  assert.equal(e.get('J12'), 'Math')
  assert.equal(e.get('K22'), 4)
})

test('a build keeps its Subject and Term, an old build gets a subject from its name, and the template title names the group once', async () => {
  const { cleanBuild, emptyBuild, guessSubject } = await import('../lib/trBuilder.js')
  const { templateEdits } = await import('../lib/resultsTemplate.js')
  const { builderPackage } = await import('../lib/trBuilderPackage.js')
  assert.equal(emptyBuild().subject, ''); assert.equal(cleanBuild({ subject: ' Math  ', term: '2' }).term, '2'); assert.equal(cleanBuild({ term: '9' }).term, ''); assert.equal(cleanBuild({ term: '4' }).term, '')
  assert.equal(guessSubject('Mathematics Lawaan', { section: 'Lawaan' }), 'Mathematics')
  assert.equal(guessSubject('Grade 9 Mulawin Term 2 Examination Mathematics', { section: 'Mulawin' }), 'Mathematics')
  const pkg = builderPackage({ hp: 10, ip: { freq: { 4: 1 }, correct: {} }, non: { freq: {}, correct: {} }, competencies: [] }, 'ip')
  assert.equal(templateEdits({ pkg, school: {}, test: { title: 'Term 2 Examination', subject: 'M', term: '2' }, cls: null, group: 'ip' }).get('J12'), 'Term 2 Examination (IP)')
  assert.equal(templateEdits({ pkg, school: {}, test: { title: 'Quiz', subject: 'M', term: '2' }, cls: null, group: 'non' }).get('J12'), 'Term 2 Quiz (Non-IP)')
})
