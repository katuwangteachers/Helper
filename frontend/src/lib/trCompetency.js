// testresult S2: "Competency Performance Analysis" of the TR sheet (rows 82+ of TR.xlsx). Pure (no React).
// Same rules as Easential's computeCompetencyExportData: for each competency, its items' correct-response counts give
//   Total Test Items = items, Total Score = sum of correct responses, Mean = Total Score / items,
//   Mean Percentage Score = Mean / cases x 100, Variance = population variance of the item counts, SD = its square root.
// The competencies and their items come from the test (Test page tags); items tagged to two competencies count in both.
import { mergedCompetencies, itemsToText } from './tests.js'

const r2 = (x) => Math.round(x * 100) / 100
export const tone = (pct) => (pct >= 75 ? 'good' : pct >= 50 ? 'mid' : 'weak')
const toneWord = (pct) => (pct >= 75 ? 'strong' : pct >= 50 ? 'moderate' : 'developing')

// `correct`: { item number: learners who got it right } (void items missing). `bands`: scoreBands() result.
export function competencyAnalysis({ test, correct, cases, mps, bands }) {
  const { list } = mergedCompetencies(test)
  const notes = []
  const rows = []
  let withoutItems = 0
  for (const c of list) {
    const items = c.items.filter((n) => correct[n] !== undefined) // void items are not counted
    if (!c.items.length) { withoutItems++; continue }
    if (!items.length) continue
    const counts = items.map((n) => correct[n])
    const totalScore = counts.reduce((s, v) => s + v, 0)
    const mean = totalScore / items.length
    const variance = counts.reduce((s, v) => s + (v - mean) ** 2, 0) / items.length
    const meanPct = cases > 0 ? (mean / cases) * 100 : 0
    rows.push({
      key: c.key, code: c.code, name: c.name, level: c.level, items, placement: itemsToText(items), totalItems: items.length, totalScore,
      mean: r2(mean), meanPct: r2(meanPct), variance: r2(variance), sd: r2(Math.sqrt(variance)), tone: tone(meanPct),
    })
  }
  if (withoutItems) notes.push(`${withoutItems} competenc${withoutItems === 1 ? 'y has' : 'ies have'} no item numbers yet (Test page).`)
  const ranked = [...rows].sort((a, b) => b.meanPct - a.meanPct)
  const ready = rows.length > 0 && cases > 0
  return { rows, ready, strongest: ready ? ranked[0] : null, weakest: ready ? ranked.at(-1) : null, conclusion: conclusionText({ rows: ranked, cases, mps, bands, withoutItems, defined: list.length }), notes }
}

// One paragraph for the bottom of the competency table (same sentences as the reference, plain text).
export function conclusionText({ rows, cases, mps, bands, withoutItems = 0, defined = 0 }) {
  if (!rows.length || !cases) {
    const lines = ['Competency Performance Summary is not available yet. It needs learning competencies with item numbers (Test page) and checked papers with answers.']
    if (!cases) lines.push('No checked papers are saved for this test, so mastery cannot be worked out.')
    if (!defined) lines.push('No learning competencies are set for this test.')
    else if (withoutItems) lines.push(`${withoutItems} of ${defined} competenc${defined === 1 ? 'y has' : 'ies have'} no item numbers yet.`)
    return lines.join(' ')
  }
  const top = rows[0], bottom = rows.at(-1)
  const word = toneWord(mps ?? 0)
  const nameOf = (r) => r.name || r.code || r.placement
  const overall = word === 'strong' ? 'The overall competency performance is strong and reflects solid mastery of the assessed learning objectives.'
    : word === 'moderate' ? 'The overall competency performance is moderate and shows a good foundation with room for targeted growth.'
      : 'The overall competency performance is developing and suggests focused intervention is needed in select areas.'
  const rec = word === 'strong' ? 'Continue to reinforce current instruction while monitoring the lower-performing competencies to sustain this performance level.'
    : word === 'moderate' ? 'Focus on targeted remediation for weaker competencies to convert moderate performance into consistent mastery.'
      : 'Prioritize intensive support for the lowest-performing competency areas to close the proficiency gap efficiently.'
  const get = (id) => bands.find((b) => b.id === id)?.pct ?? 0
  return [
    `Based on the competency profile, the mean percentage score is ${(mps ?? 0).toFixed(2)}%, which points to ${word} performance overall.`,
    overall,
    `The strongest area is ${nameOf(top)} with an average competency score of ${top.mean.toFixed(2)} and a mastery percentage of ${top.meanPct.toFixed(2)}%. Conversely, ${nameOf(bottom)} shows the greatest need for reinforcement at ${bottom.meanPct.toFixed(2)}%.`,
    `The least mastered competency is ${nameOf(bottom)}, which has the lowest mastery percentage at ${bottom.meanPct.toFixed(2)}%.`,
    `Across the ${cases} learner${cases === 1 ? '' : 's'}, ${get('high').toFixed(2)}% Mastered, ${get('mid').toFixed(2)}% Nearly Mastered, and ${get('low').toFixed(2)}% Not Mastered.`,
    rec,
  ].join(' ')
}

// builder S7: rank the competencies from hardest to easiest by Mean Percentage Score, and flag the 3 hardest.
// With fewer than 4 competencies nothing is flagged (3 of 3 would be all of them), they are only ranked.
export const hardCountOf = (k) => (k >= 4 ? 3 : 0)
export function competencyRanking(rows) {
  const sorted = [...(rows || [])].sort((a, b) => a.meanPct - b.meanPct || String(a.name).localeCompare(String(b.name)))
  const h = hardCountOf(sorted.length)
  return sorted.map((r, i) => ({ ...r, rank: i + 1, hard: i < h }))
}
