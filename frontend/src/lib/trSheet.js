// testresult S1: the Test Result sheet (DepEd "TR", sheet CORRECT RESPONSE of TR.xlsx) worked out from saved scores. Pure (no React).
// Rules come from Easential's Test Results (testResultsSheetData.js); the numbers come from Katuwang's own records.
//   Ladder: one row per score from the highest possible score down to 0.
//   Frequency (C) = learners with that score. Score (D) = score x frequency.
//   No. of Correct Response (E) = learners who got item <row> right (the ladder rows also number the items 1..H).
//   % Mastery (F) = E / cases. Interpretation (G): above 74 Mastered, above 49 Nearly Mastered, else Not Mastered.
//   Check: total D must equal total E (it does when every paper is a checked paper and every item is worth 1 point).
import { itemList, fitKey, totalPoints } from './tests.js'
import { usablePapers } from './itemAnalysis.js'
import { resultRows } from './results.js'
import { competencyAnalysis } from './trCompetency.js'

export const TEMPLATE_TOP = 60 // TR.xlsx has rows for scores 60 down to 0
const r1 = (x) => Math.round(x * 10) / 10
const r2 = (x) => Math.round(x * 100) / 100

// The 7 DepEd mastery bands of the TR template (lower edge as a percent of the highest possible score).
export const TR_BANDS = [
  { label: 'Mastered', lowPct: 96 },
  { label: 'Closely Approaching Mastery', lowPct: 86 },
  { label: 'Moving Towards Mastery', lowPct: 66 },
  { label: 'Average Mastery', lowPct: 35 },
  { label: 'Low Mastery', lowPct: 15 },
  { label: 'Very Low Mastery', lowPct: 5 },
  { label: 'Absolutely No Mastery', lowPct: 0 },
]

export const interpretation = (pct) => (pct === null || pct === undefined ? '' : pct > 74 ? 'MASTERED' : pct > 49 ? 'NEARLY MASTERED' : 'NOT MASTERED')

// Score ranges of the 7 bands, and how many learners fall in each. `freq`: { score: learners }.
export function masteryLevels(hp, freq, cases) {
  const low = TR_BANDS.map((b) => (hp > 0 ? Math.ceil((b.lowPct / 100) * hp) : 0))
  const rows = TR_BANDS.map((b, i) => {
    const from = low[i], to = i === 0 ? hp : low[i - 1] - 1
    let count = 0
    for (const [s, f] of Object.entries(freq)) if (Number(s) >= from && Number(s) <= to) count += f
    return { label: b.label, from, to, range: hp > 0 ? `${from} - ${to}` : '-', count, pct: cases > 0 ? r2((count / cases) * 100) : 0 }
  })
  const count = rows.reduce((n, r) => n + r.count, 0)
  return { rows, count, pct: cases > 0 ? r2((count / cases) * 100) : 0 }
}

// The three score bands under "Computation" (75-100%, 50-74%, 0-49%). Worked out so they always add up to 100%.
// (The TR.xlsx formulas leave one score out between the middle and the lowest band; this does not.)
export function scoreBands(hp, freq, cases) {
  const t75 = Math.ceil((hp / 4) * 3), t50 = Math.ceil((hp / 4) * 2)
  const sum = (a, b) => Object.entries(freq).reduce((n, [s, f]) => (Number(s) >= a && Number(s) <= b ? n + f : n), 0)
  const pct = (n) => (cases > 0 ? r2((n / cases) * 100) : null)
  return [
    { id: 'high', label: '75-100%', from: t75, to: hp, count: sum(t75, hp), pct: pct(sum(t75, hp)) },
    { id: 'mid', label: '50-74%', from: t50, to: t75 - 1, count: sum(t50, t75 - 1), pct: pct(sum(t50, t75 - 1)) },
    { id: 'low', label: '0-49%', from: 0, to: t50 - 1, count: sum(0, t50 - 1), pct: pct(sum(0, t50 - 1)) },
  ]
}

// test, learners (of the test's class), records (scores of the test). Gives everything the sheet shows.
export function trSheet({ test, learners, records }) {
  const notes = []
  const res = resultRows({ test, learners, records })
  const scored = res.scored // learners with a score (absent, excused and no score are left out)
  const cases = scored.length
  const hpExact = totalPoints(test)
  const hp = Math.round(hpExact)
  const items = itemList(test)
  const { key, special } = fitKey(test)

  let rounded = 0
  const freq = {}
  for (const r of scored) {
    const s = Math.min(hp, Math.max(0, Math.round(r.score)))
    if (s !== r.score) rounded++
    freq[s] = (freq[s] || 0) + 1
  }
  if (rounded) notes.push(`${rounded} score${rounded === 1 ? ' has' : 's have'} a decimal and was rounded to a whole number for the table.`)
  const fractional = hp !== hpExact
  if (fractional) notes.push('The test points are not a whole number, so the highest possible score was rounded.')

  // Correct responses per item (needs checked papers; typed scores have no answers).
  const { papers, skipped } = usablePapers(test, records.filter((r) => scored.some((x) => x.learner.id === r.learnerId)))
  const onePoint = items.length > 0 && items.every((it) => Number(it.part.points) === 1)
  const eReady = cases > 0 && papers.length === cases && onePoint
  if (cases > 0 && !eReady) {
    if (skipped.typed) notes.push(`${skipped.typed} typed score${skipped.typed === 1 ? ' has' : 's have'} no answers, so "No. of Correct Response" cannot be worked out.`)
    else if (!onePoint) notes.push('Items are not all worth 1 point, so "No. of Correct Response" is left empty.')
    else if (papers.length !== cases) notes.push('Some papers could not be read for answers (no key or an unfinished set), so "No. of Correct Response" is left empty.')
  }
  const correct = {}
  if (eReady) {
    for (const it of items) {
      const sp = special[it.n] || ''
      if (sp === 'void') continue
      correct[it.n] = sp === 'bonus' ? cases : papers.filter((p) => { const a = p.byBase[it.n]; return !!a && (a.st === 'ok' || a.st === 'light') && a.a === key[it.n - 1] }).length
    }
  }

  const ladder = []
  for (let s = hp; s >= 0; s--) {
    const f = freq[s] || 0
    const e = eReady && s >= 1 && correct[s] !== undefined ? correct[s] : null
    const pct = e !== null && cases > 0 ? r2((e / cases) * 100) : null
    ladder.push({ score: s, f, d: f * s, e, pct, text: interpretation(pct) })
  }
  const totalD = ladder.reduce((n, r) => n + r.d, 0)
  const totalE = eReady ? ladder.reduce((n, r) => n + (r.e || 0), 0) : null
  const totals = { f: cases, d: totalD, e: totalE }
  const balanced = totalE === null ? null : totalD === totalE
  if (balanced === false) notes.push('Total Score (Frequency) is not equal to Total No. of Correct Response. Check the key, void and bonus items and the papers.')

  const mean = cases ? r2(totalD / cases) : null
  const sqrtMean = mean === null ? null : r2(Math.sqrt(mean))
  const mps = mean === null || hp <= 0 ? null : r2((mean / hp) * 100)
  const scores = Object.keys(freq).map(Number)
  const above = cases ? r2((scored.filter((r) => Math.round(r.score) > mean).length / cases) * 100) : null
  const stats = {
    highestPossible: hp, highest: cases ? Math.max(...scores) : null, lowest: cases ? Math.min(...scores) : null,
    cases, totalCorrect: totalD, mean, sqrtMean, // "Standard Deviation" in TR.xlsx is the square root of the mean
    mps, aboveMean: above, tabulatedMean: mps === null ? null : r2(mps / 2 + 50), level: mps === null ? '' : (TR_BANDS.find((b) => mps >= b.lowPct) || TR_BANDS.at(-1)).label,
  }
  const bands = scoreBands(hp, freq, cases)
  const competencies = competencyAnalysis({ test, correct, cases, mps, bands })
  notes.push(...competencies.notes)
  return {
    hp, cases, ladder, totals, balanced, stats, rounded, eReady, notes,
    bands, competencies, levels: masteryLevels(hp, freq, cases),
    exportable: hp >= 1 && hp <= TEMPLATE_TOP && !fractional,
    absent: res.counts.absent + res.counts.excused, noScore: res.counts.none,
  }
}
