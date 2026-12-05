// s24: competency analysis and the intervention list.
// Percent correct per competency from the saved answers of checked papers (typed scores have no answers, so they are not used).
// Void, bonus and no-key items are not counted. An item tagged to two competencies counts in both. Untagged items show as "(No competency)".
// Competencies of different tests are the same when they have the same code (or no code and the same name).
import { fitKey, mergedCompetencies, totalItems } from './tests.js'
import { usablePapers } from './itemAnalysis.js'
import { learnerName } from './classes.js'
import { DEFAULT_PASS } from './mps.js'

export const MASTERY_DEFAULT = DEFAULT_PASS
const r1 = (x) => Math.round(x * 10) / 10
const NONE_KEY = '(none)'

export function analyseCompetencies({ tests, recordsByTest, learners = [], mastery = MASTERY_DEFAULT }) {
  const lrBy = new Map(learners.map((l) => [l.id, l]))
  const comps = new Map() // key -> { key, name, code, level, items, tests:Set, attempts, correct, by: Map(learnerId -> {c, t}) }
  const skipped = { noKey: 0, set: 0, typed: 0 }
  let papers = 0, testsUsed = 0, testsNoTags = 0
  const bump = (g, learnerId, right) => {
    g.attempts++; if (right) g.correct++
    const x = g.by.get(learnerId) || { c: 0, t: 0 }; x.t++; if (right) x.c++; g.by.set(learnerId, x)
  }
  const grab = (key, base) => { if (!comps.has(key)) comps.set(key, { ...base, key, items: 0, tests: new Set(), attempts: 0, correct: 0, by: new Map() }); return comps.get(key) }

  for (const test of tests) {
    const { papers: used, skipped: sk } = usablePapers(test, recordsByTest.get(test.id) || [])
    skipped.noKey += sk.noKey; skipped.set += sk.set; skipped.typed += sk.typed
    if (!used.length) continue
    const { key, special } = fitKey(test)
    const counted = (n) => !!key[n - 1] && !special[n]
    const list = mergedCompetencies(test).list
    if (!list.length) testsNoTags++
    testsUsed++; papers += used.length
    const tagged = new Set(list.flatMap((c) => c.items))
    const hit = (pp, n) => { const a = pp.byBase[n]; return !!a && (a.st === 'ok' || a.st === 'light') && a.a === key[n - 1] }
    const feed = (g, itemNos) => {
      const ns = itemNos.filter(counted)
      if (!ns.length) return
      g.items += ns.length; g.tests.add(test.id)
      for (const pp of used) for (const n of ns) if (pp.byBase[n]) bump(g, pp.learnerId, hit(pp, n))
    }
    for (const c of list) feed(grab(c.key, { name: c.name, code: c.code, level: c.level }), c.items)
    const rest = Array.from({ length: totalItems(test) }, (_, i) => i + 1).filter((n) => !tagged.has(n))
    feed(grab(NONE_KEY, { name: '(No competency)', code: '', level: '' }), rest)
  }

  const finish = (g) => {
    const pct = g.attempts ? r1((g.correct / g.attempts) * 100) : null
    const below = []
    for (const [id, x] of g.by) { const p = r1((x.c / x.t) * 100); if (p < mastery) below.push({ learnerId: id, name: lrBy.get(id) ? learnerName(lrBy.get(id)) : 'Unknown learner', pct: p, right: x.c, of: x.t }) }
    below.sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name))
    return { key: g.key, name: g.name, code: g.code, level: g.level, items: g.items, tests: g.tests.size, learners: g.by.size, attempts: g.attempts, pct, mastered: pct !== null && pct >= mastery, below }
  }
  const all = [...comps.values()].filter((g) => g.attempts).map(finish)
  const rows = all.filter((r) => r.key !== NONE_KEY).sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name))
  rows.filter((r) => !r.mastered).slice(0, 3).forEach((r) => { r.first = true })
  const untagged = all.find((r) => r.key === NONE_KEY) || null

  // Intervention list: each learner with the competencies they are below mastery in.
  const per = new Map()
  for (const r of rows) for (const b of r.below) {
    const e = per.get(b.learnerId) || { learnerId: b.learnerId, name: b.name, list: [] }
    e.list.push({ name: r.name, code: r.code, pct: b.pct }); per.set(b.learnerId, e)
  }
  const intervention = [...per.values()].map((e) => ({ ...e, count: e.list.length, list: e.list.sort((a, b) => a.pct - b.pct) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  return { papers, testsUsed, testsNoTags, skipped, rows, untagged, intervention, hasTags: rows.length > 0 }
}

const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
export function competencyCsv(res, mastery = MASTERY_DEFAULT) {
  const lines = [['Competency', 'Code', 'Level', 'Items', 'Learners', '% correct', 'Below mastery', 'Status'].map(q).join(',')]
  for (const r of res.rows) lines.push([r.name, r.code, r.level, r.items, r.learners, r.pct, r.below.length, r.mastered ? 'Mastered' : r.first ? 'Reteach first' : 'Reteach'].map(q).join(','))
  if (res.untagged) lines.push([res.untagged.name, '', '', res.untagged.items, res.untagged.learners, res.untagged.pct, res.untagged.below.length, ''].map(q).join(','))
  lines.push(q(`Mastery mark ${mastery}%`))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
export function interventionCsv(res) {
  const lines = [['Learner', 'Competencies below mastery', 'Which (% correct)'].map(q).join(',')]
  for (const e of res.intervention) lines.push([e.name, e.count, e.list.map((c) => `${c.name}${c.code ? ` [${c.code}]` : ''} ${c.pct}%`).join('; ')].map(q).join(','))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
