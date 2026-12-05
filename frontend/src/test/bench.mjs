// s29h: speed check of the compute side (not a unit test: the name has no .test.js). Run: node frontend/src/test/bench.mjs
// Times item analysis, KR-20 and re-scoring at 100 / 300 / 1000 papers of 100 items, and the scan + bubble reading of a pretend phone photo.
// It does NOT time what the browser does (JPEG decode, canvas, PDF); that is the "speed" line under "Still to check by eye".
import { analyseItems } from '../lib/itemAnalysis.js'
import { reliability } from '../lib/reliability.js'
import { emptyTest, emptyPart } from '../lib/tests.js'
import { rescoreRecord } from '../lib/rescore.js'
import { photo, makeSheet } from './scanFx.js'
import { scanSheet } from '../lib/scan.js'
import { checkSheet } from '../lib/read.js'
const T = (l, f) => { const t0 = performance.now(); const r = f(); console.log(l.padEnd(46), (performance.now() - t0).toFixed(0) + ' ms'); return r }
const ITEMS = 100, tags = 'ABCD'
const t = emptyTest({ classId: 'c1', schoolYear: '2026-2027' }); t.id = 't1'
t.parts = [{ id: 'p1', type: 'mc', count: ITEMS, points: 1, choices: 4, tagStyle: 'letters' }]
t.key = Array.from({ length: ITEMS }, (_, i) => tags[i % 4])
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
for (const n of [100, 300, 1000]) {
  const recs = Array.from({ length: n }, (_, r) => { const ans = {}; let score = 0
    for (let i = 1; i <= ITEMS; i++) { const a = rnd() < 0.4 + 0.4 * (r / n) ? t.key[i - 1] : tags[Math.floor(rnd() * 4)]; if (a === t.key[i - 1]) score++; ans[i] = { a, st: 'ok', ok: a === t.key[i - 1] } }
    return { id: 'r' + r, learnerId: 'l' + r, score, total: ITEMS, set: '', answers: ans, pages: { 1: {} } } })
  T(`item analysis ${ITEMS} items x ${n} papers`, () => analyseItems(t, recs))
  T(`KR-20 ${ITEMS} items x ${n} papers`, () => reliability(t, recs))
  if (n === 100) T(`re-score ${n} records`, () => recs.forEach((r) => rescoreRecord(t, r, () => 1)))
}
const sheet = makeSheet('a4')
const t2 = emptyTest('c1', '2026-2027', '1'); t2.id = 'test_abc123xyz'; t2.parts = [{ ...emptyPart('mc'), count: 30 }, { ...emptyPart('tf'), count: 10 }]
for (const [iw, ih, q] of [[1950, 2550, [[315, 240], [1635, 300], [1575, 2100], [240, 2040]]], [2400, 3200, [[390, 300], [2020, 370], [1940, 2590], [300, 2520]]]]) {
  const img = photo(sheet, q, iw, ih); let r
  const ts = Array.from({ length: 5 }, () => { const t0 = performance.now(); r = scanSheet(img, {}); return performance.now() - t0 })
  console.log(`scan ${iw}x${ih}: first ${ts[0].toFixed(0)} ms, then about ${(ts.slice(1).reduce((a, b) => a + b) / 4).toFixed(0)} ms (found ${r.found} marks, ${r.dpi} dpi)`)
  if (r.rectified) T('  read bubbles + score (40 items)', () => checkSheet(r.rectified, sheet.pages[0].bubbles, t2, 'A'))
}
