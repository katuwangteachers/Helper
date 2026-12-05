// builder S6: a build seen as a Saved test result. Same shape as buildPackage() of resultsPackage.js, so PackageBody can show it.
// Tabs a typed result can have: Correct responses, MPS, Competencies analysis. Item analysis needs the answers of each learner and Students raw scores
// needs the names, which typed data does not have, so those two are left out. Pure (no React).
import { builderSheet, builderNotes, builderCompetencies, groupOf } from './trBuilder.js'
import { summarize, DEFAULT_PASS } from './mps.js'
import { PACKAGE_TABS } from './resultsPackage.js'

export const BUILDER_TABS = PACKAGE_TABS.filter((t) => ['correct', 'mps', 'comps'].includes(t.id))

// build = a clean build, which = 'all' | 'ip' | 'non'
export function builderPackage(build, which = 'all', pass = DEFAULT_PASS) {
  const sheet = builderSheet(build.hp, groupOf(build, which))
  const pcts = []
  for (const r of sheet.ladder) for (let i = 0; i < r.f; i++) pcts.push(Math.round((r.score / build.hp) * 1000) / 10)
  const summary = summarize(pcts, pass)
  const cp = builderCompetencies(sheet, build.competencies)
  const out = {
    ...sheet,
    eReady: sheet.totals.e !== null,
    notes: builderNotes(sheet),
    competencies: cp.ready ? cp : { rows: [], conclusion: '' },
  }
  return {
    res: { rows: [], scored: new Array(sheet.cases).fill(0), summary, hasGrade: false, mpsGrade: null, counts: { absent: 0, excused: 0, none: 0 } },
    sheet: out, items: { papers: 0, items: [] }, rel: null, comps: { hasTags: false, rows: [], intervention: [] }, pass,
  }
}

// The record in the list of saved packages (resultsSaved.js). id is the build's id; kind tells Open which page to show.
export function builderEntry(build, now = new Date()) {
  const p = builderPackage(build, 'all')
  const name = (build.name || 'Untitled').slice(0, 120)
  return { id: build.id, kind: 'builder', name, file: 'Typed result (Builder)', at: now.toISOString(), mps: p.sheet.cases ? p.sheet.stats.mps : null, scored: p.sheet.cases, of: p.sheet.cases, pass: DEFAULT_PASS, head: '' }
}
