// s22: item analysis from the saved answers of a test.
// - Difficulty (p): share of learners who got the item right. Levels as in DepEd item analysis:
//   0-0.20 very difficult, 0.21-0.40 difficult, 0.41-0.60 average, 0.61-0.80 easy, 0.81-1.00 very easy.
// - Discrimination (D): (right in the upper 27% - right in the lower 27%) / group size. 0.40+ very good, 0.30-0.39 good,
//   0.20-0.29 fair, 0.00-0.19 poor, below 0 negative (often a wrong key).
// - Distractors: how many learners chose each bubble, blank and double.
// - Verdict: Keep (D 0.30+ and p 0.20-0.90), Revise (D 0.20-0.29, or good D but a very easy/difficult item, or a distractor nobody chose),
//   Discard (D below 0.20). Bonus and void items are not analysed.
// Answers are saved in the item order of the set the learner had; they are mapped back to Set A order first.
import { fitKey, itemList, setItemMap, bubblesOf } from './tests.js'

export const MIN_PAPERS = 6 // below this the upper/lower groups are too small to mean anything
const r2 = (x) => Math.round(x * 100) / 100

export const difficultyLabel = (p) => (p <= 0.2 ? 'Very difficult' : p <= 0.4 ? 'Difficult' : p <= 0.6 ? 'Average' : p <= 0.8 ? 'Easy' : 'Very easy')
export const discriminationLabel = (d) => (d >= 0.4 ? 'Very good' : d >= 0.3 ? 'Good' : d >= 0.2 ? 'Fair' : d >= 0 ? 'Poor' : 'Negative')

// Papers that can be analysed: checked (not typed), scored (a key was there), with answers.
export function usablePapers(test, records) {
  const used = [], skipped = { noKey: 0, typed: 0, set: 0 }
  const maps = {}
  for (const rec of records) {
    if (rec.manual || !rec.answers || !Object.keys(rec.answers).length) { skipped.typed++; continue }
    if (rec.score === null || rec.score === undefined) { skipped.noKey++; continue }
    const L = rec.set || 'A'
    maps[L] ||= setItemMap(test, L)
    if (!maps[L].ready) { skipped.set++; continue }
    const byBase = {}
    for (const [n, a] of Object.entries(rec.answers)) { const base = maps[L].map[Number(n) - 1]; if (base) byBase[base] = a }
    used.push({ score: rec.score, byBase, id: rec.id, learnerId: rec.learnerId })
  }
  return { papers: used, skipped }
}

export function analyseItems(test, records) {
  const { papers, skipped } = usablePapers(test, records)
  const { key, special } = fitKey(test)
  const N = papers.length
  const k = N >= MIN_PAPERS ? Math.max(1, Math.round(N * 0.27)) : 0
  const ranked = [...papers].sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)))
  const upper = ranked.slice(0, k), lower = k ? ranked.slice(N - k) : []
  const hit = (pp, n) => { const a = pp.byBase[n]; return !!a && (a.st === 'ok' || a.st === 'light') && a.a === key[n - 1] }
  const items = itemList(test).map((it) => {
    const n = it.n, sp = special[n] || '', want = key[n - 1] || ''
    const tags = bubblesOf(it.part)
    const base = { n, part: it.part.type, key: want, special: sp, tags }
    if (sp === 'void' || sp === 'bonus') return { ...base, verdict: '', notes: [sp === 'void' ? 'Void: not counted.' : 'Bonus: everyone gets the points.'] }
    if (!want) return { ...base, verdict: '', notes: ['No answer in the key for this item.'] }
    const counts = Object.fromEntries(tags.map((t) => [t, 0])); let blank = 0, double = 0, seen = 0
    for (const pp of papers) {
      const a = pp.byBase[n]; if (!a) continue
      seen++
      if (a.st === 'blank') blank++
      else if (a.st === 'double') double++
      else if (a.a in counts) counts[a.a]++
    }
    const right = papers.filter((pp) => hit(pp, n)).length
    const p = seen ? r2(right / seen) : null
    const D = k ? r2((upper.filter((pp) => hit(pp, n)).length - lower.filter((pp) => hit(pp, n)).length) / k) : null
    const notes = []
    const wrongTags = tags.filter((t) => t !== want)
    const unused = seen >= MIN_PAPERS ? wrongTags.filter((t) => counts[t] === 0) : []
    if (unused.length && wrongTags.length > 1) notes.push(`Nobody chose ${unused.join(', ')}: replace ${unused.length === 1 ? 'that choice' : 'those choices'}.`)
    const top = wrongTags.reduce((best, t) => (counts[t] > (counts[best] ?? -1) ? t : best), '')
    if (top && counts[top] > counts[want] && seen >= MIN_PAPERS) notes.push(`More learners chose ${top} than the key (${want}). Check the key.`)
    if (D !== null && D < 0) notes.push('Negative discrimination: the lower group did better. Check the key.')
    let verdict = ''
    if (D !== null && p !== null) {
      if (D < 0.2) verdict = 'Discard'
      else if (D < 0.3) verdict = 'Revise'
      else if (p < 0.2 || p > 0.9) { verdict = 'Revise'; notes.push(p > 0.9 ? 'Almost everyone got it right.' : 'Almost nobody got it right.') }
      else verdict = 'Keep'
      if (verdict === 'Keep' && unused.length && wrongTags.length > 1) verdict = 'Revise'
    } else notes.push(`Needs at least ${MIN_PAPERS} checked papers for a verdict.`)
    return { ...base, p, pLabel: p === null ? '' : difficultyLabel(p), D, DLabel: D === null ? '' : discriminationLabel(D), counts, blank, double, seen, upperRight: k ? upper.filter((pp) => hit(pp, n)).length : null, lowerRight: k ? lower.filter((pp) => hit(pp, n)).length : null, verdict, notes }
  })
  const tally = (v) => items.filter((i) => i.verdict === v).length
  return { papers: N, k, skipped, items, summary: { keep: tally('Keep'), revise: tally('Revise'), discard: tally('Discard') }, enough: N >= MIN_PAPERS }
}

export const countsText = (it) => (it.counts ? [...it.tags.map((t) => `${t}${t === it.key ? '*' : ''} ${it.counts[t]}`), ...(it.blank ? [`blank ${it.blank}`] : []), ...(it.double ? [`two ${it.double}`] : [])].join(' · ') : '')

export function itemsCsv(res, testLabel) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [['Item', 'Key', 'Difficulty (p)', 'Level', 'Discrimination (D)', 'Level', 'Choices', 'Verdict', 'Notes'].map(q).join(',')]
  for (const it of res.items) lines.push([it.n, it.key, it.p ?? '', it.pLabel || '', it.D ?? '', it.DLabel || '', countsText(it), it.verdict, it.notes.join(' ')].map(q).join(','))
  lines.push(q(`${testLabel}: ${res.papers} papers, upper and lower groups of ${res.k}`))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
