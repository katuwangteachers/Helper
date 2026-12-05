// Consolidator s6: the school-wide report like the Easential "Consolidated Test Result": one row per subject, one column group per grade level
// (CASES, HPS, HSO, LSO, MEAN, MPS), the AVERAGE of the subject, the MPS bars, the comparative report, and the analysis. Pure functions.
// Rules taken from that report: a grade's figures pool its sections (cases added, mean = total score / cases, HPS = the most common one, HSO highest, LSO lowest);
// a subject's AVERAGE is the plain average of the grade levels that have cases (one vote per grade), its cases are added.
import { periodKey, ipPass } from './consolidate.js'
import { levelOf } from './mps.js'
import { cleanSettings, gradeIn, orderNames, keyOf } from './consolidateSettings.js'

const r2 = (n) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 100) / 100)
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const gnum = (a, b) => Number(a) - Number(b)
export const PASSING_LINE = 66 // the Moving Towards Mastery line (lib/mps.js LEVELS)
export const bandOf = (mps) => (mps === null || mps === undefined ? null : mps >= 75 ? { id: 'good', label: 'Mastered' } : mps >= 50 ? { id: 'mid', label: 'Nearly Mastered' } : { id: 'low', label: 'Not Mastered' })

// the figures of one subject in one grade: rows = the sheets (sections)
export function gradeCell(rows) {
  const ok = rows.filter((r) => r.n > 0 && r.tot !== null && r.tot !== undefined)
  if (!ok.length) return null
  const cases = ok.reduce((s, r) => s + r.n, 0), total = ok.reduce((s, r) => s + r.tot, 0)
  const count = new Map()
  for (const r of ok) if (r.hps) count.set(r.hps, (count.get(r.hps) || 0) + 1)
  let hps = null, best = -1
  for (const [v, c] of count) if (c > best) { hps = v; best = c }
  const hso = ok.map((r) => r.hso).filter((x) => typeof x === 'number'), lso = ok.map((r) => r.lso).filter((x) => typeof x === 'number')
  const mean = total / cases
  return { cases, hps, hso: hso.length ? Math.max(...hso) : null, lso: lso.length ? Math.min(...lso) : null, mean: r2(mean), mps: hps ? r2((mean / hps) * 100) : null, sections: ok.length, mixedHps: count.size > 1, src: ok.map((r) => `${r.sec}${r.ip ? ' (' + r.ip + ')' : ''}: ${r.n} cases · ${r.file || r.sheet}`) }
}

// a component subject (MAPEH, TLE...) in one grade: the plain average of its parts' MPS and mean (one vote per part), the cases are the most any part has
// (the same learners take every part); HSO / LSO of different parts do not add up, so they stay empty, and HPS shows only when the parts agree.
function groupCell(parts) {
  const ok = parts.filter((p) => p.cell && p.cell.mps !== null)
  if (!ok.length) return null
  const cs = ok.map((p) => p.cell)
  const hps = new Set(cs.map((c) => c.hps).filter(Boolean))
  return { cases: Math.max(...cs.map((c) => c.cases)), hps: hps.size === 1 ? [...hps][0] : null, hso: null, lso: null, mean: r2(avg(cs.map((c) => c.mean))), mps: r2(avg(cs.map((c) => c.mps))), sections: cs.reduce((n, c) => n + c.sections, 0), mixedHps: hps.size > 1, src: ok.flatMap((p) => p.cell.src.map((x) => `${p.name} · ${x}`)) }
}

// reports -> { grades: ['7', ...], rows: [{ subj, cells: { '7': cell | null }, avg: { cases, mean, mps } | null }] }
// settings (lib/consolidateSettings.js) are optional: grade range, subject order, hidden subjects, component subjects.
export function matrix(reports, { period = '', ip = '', settings = null } = {}) {
  const cfg = settings ? cleanSettings(settings) : null
  const rows0 = reports.filter((r) => (!period || periodKey(r.per) === period) && ipPass(r, ip) && r.grade && (!cfg || gradeIn(r.grade, cfg)))
  const grades = [...new Set(rows0.map((r) => r.grade))].sort(gnum)
  const subjects = [...new Set(rows0.map((r) => r.subj))].sort()
  const rowOf = (subj, cells, extra = {}) => {
    const have = grades.map((g) => cells[g]).filter((c) => c && c.mps !== null)
    const any = grades.map((g) => cells[g]).filter(Boolean)
    return { subj, cells, avg: have.length ? { cases: any.reduce((s, c) => s + c.cases, 0), mean: r2(avg(have.map((c) => c.mean))), mps: r2(avg(have.map((c) => c.mps))) } : null, ...extra }
  }
  let rows = subjects.map((subj) => {
    const cells = {}
    for (const g of grades) cells[g] = gradeCell(rows0.filter((r) => r.subj === subj && r.grade === g))
    return rowOf(subj, cells)
  })
  if (cfg) {
    const byKey = new Map(rows.map((r) => [keyOf(r.subj), r]))
    const made = [], absorbed = new Set()
    for (const g of cfg.groups) {
      if (byKey.has(keyOf(g.name))) continue // the files already have a subject of that name
      const parts = g.parts.map((p) => byKey.get(keyOf(p))).filter(Boolean)
      if (!parts.length) continue
      const cells = {}
      for (const gr of grades) cells[gr] = groupCell(parts.map((p) => ({ name: p.subj, cell: p.cells[gr] })))
      made.push(rowOf(g.name, cells, { parts: parts.map((p) => p.subj) }))
      if (!g.keep) for (const p of parts) absorbed.add(keyOf(p.subj))
    }
    const hide = new Set(cfg.hidden.map(keyOf))
    const all = [...rows.filter((r) => !absorbed.has(keyOf(r.subj))), ...made].filter((r) => !hide.has(keyOf(r.subj)))
    const rank = new Map(orderNames(all.map((r) => r.subj), cfg.order).map((n, i) => [n, i]))
    rows = all.sort((a, b) => rank.get(a.subj) - rank.get(b.subj))
  }
  return { grades, rows, sheets: rows0.length }
}

// the comparative report card
export function summary(m) {
  const withAvg = m.rows.filter((r) => r.avg && r.avg.mps !== null)
  if (!withAvg.length) return null
  const sorted = [...withAvg].sort((a, b) => b.avg.mps - a.avg.mps)
  const school = r2(avg(withAvg.map((r) => r.avg.mps)))
  const gradeAvg = m.grades.map((g) => ({ grade: g, mps: r2(avg(m.rows.map((r) => r.cells[g]?.mps).filter((x) => typeof x === 'number'))) })).filter((g) => g.mps !== null)
  const gs = [...gradeAvg].sort((a, b) => b.mps - a.mps)
  return { school, band: bandOf(school), high: sorted[0], low: sorted[sorted.length - 1], topGrade: gs[0] || null, lowGrade: gs[gs.length - 1] || null, gradeAvg, needs: sorted.filter((r) => r.avg.mps < 50).reverse() }
}

// analysis: the sentence, learning areas ranked with their level, and the grade-level comparison (population SD of a subject's MPS across the grades)
export function analysis(m) {
  const sum = summary(m)
  if (!sum) return null
  const ranked = m.rows.filter((r) => r.avg && r.avg.mps !== null).map((r) => ({ subj: r.subj, mps: r.avg.mps, level: levelOf(r.avg.mps) })).sort((a, b) => b.mps - a.mps)
  const levels = new Map()
  for (const r of ranked) levels.set(r.level, (levels.get(r.level) || 0) + 1)
  const common = [...levels].sort((a, b) => b[1] - a[1])[0][0]
  const below = ranked.filter((r) => r.mps < PASSING_LINE).length
  const hi = ranked[0], lo = ranked[ranked.length - 1]
  const compare = m.rows.map((r) => {
    const v = m.grades.map((g) => r.cells[g]?.mps).filter((x) => typeof x === 'number')
    const mean = avg(v)
    return { subj: r.subj, mps: Object.fromEntries(m.grades.map((g) => [g, r.cells[g]?.mps ?? null])), sd: v.length > 1 ? r2(Math.sqrt(avg(v.map((x) => (x - mean) ** 2)))) : null }
  })
  let drop = null
  for (let i = 1; i < sum.gradeAvg.length; i++) { const d = r2(sum.gradeAvg[i - 1].mps - sum.gradeAvg[i].mps); if (d > 0 && (!drop || d > drop.points)) drop = { from: sum.gradeAvg[i - 1].grade, to: sum.gradeAvg[i].grade, points: d } }
  const text = `Across all grade levels, ${hi.subj} is the strongest learning area (MPS ${hi.mps}) and ${lo.subj} is the weakest (MPS ${lo.mps}). ${below} of ${ranked.length} learning areas are below the ${PASSING_LINE} Moving Towards Mastery line, and the most common level is ${common}.${sum.lowGrade && sum.gradeAvg.length > 1 ? ` Grade ${sum.lowGrade.grade} needs the most support, with the lowest average MPS (${sum.lowGrade.mps}).` : ''}`
  const gradeLine = sum.lowGrade && sum.gradeAvg.length > 1 ? `Grade ${sum.lowGrade.grade} has the lowest average MPS (${sum.lowGrade.mps}).${drop ? ` The biggest drop is from Grade ${drop.from} to Grade ${drop.to} (${drop.points} points).` : ''}` : ''
  return { text, gradeLine, ranked, levels: [...levels].map(([level, count]) => ({ level, count })), below, hi, lo, compare, grades: m.grades }
}

// ---- documents (print and Excel), same shape as lib/reportDoc.js ----
const STAT = ['Cases', 'HPS', 'HSO', 'LSO', 'Mean', 'MPS %']
const v = (x) => (x === null || x === undefined ? '' : x)
export function matrixDoc({ m, periodText, year }) {
  const sum = summary(m)
  const head = ['Subject', ...m.grades.flatMap((g) => STAT.map((s) => `Grade ${g} ${s}`)), 'Average cases', 'Average mean', 'Average MPS %']
  const sections = [{ heading: 'Consolidated test results', head, rows: m.rows.map((r) => [r.subj, ...m.grades.flatMap((g) => { const c = r.cells[g]; return c ? [c.cases, v(c.hps), v(c.hso), v(c.lso), v(c.mean), v(c.mps)] : ['', '', '', '', '', ''] }), ...(r.avg ? [r.avg.cases, v(r.avg.mean), v(r.avg.mps)] : ['', '', ''])]) }]
  if (sum) sections.push({ heading: 'Comparative report', head: ['', 'Subject / grade', 'MPS %'], rows: [
    ['School-wide average MPS', sum.band.label, sum.school], ['Highest-performing subject', sum.high.subj, sum.high.avg.mps], ['Lowest-performing subject', sum.low.subj, sum.low.avg.mps],
    ...(sum.gradeAvg.length > 1 ? [['Top grade level', `Grade ${sum.topGrade.grade}`, sum.topGrade.mps], ['Lowest grade level', `Grade ${sum.lowGrade.grade}`, sum.lowGrade.mps]] : []),
    ...sum.needs.map((r) => ['Needs intervention (below 50% MPS)', r.subj, r.avg.mps])] })
  return { title: 'CONSOLIDATED TEST RESULT', landscape: true, lines: [[periodText, year && `S.Y. ${year}`].filter(Boolean).join(' · ')], sections,
    note: 'HPS = highest possible score, HSO = highest score obtained, LSO = lowest score obtained. A grade pools its sections; the average is the plain average of the grade levels. Mastered 75-100, Nearly Mastered 50-74, Not Mastered 0-49.' }
}
export function analysisDoc({ m, periodText, year }) {
  const a = analysis(m)
  const sections = a ? [
    { heading: 'Analysis', head: [], rows: [[a.text]] },
    { heading: 'Learning areas ranked by MPS', head: ['Rank', 'Learning area', 'MPS %', 'Level'], rows: a.ranked.map((r, i) => [i + 1, r.subj, r.mps, r.level]) },
    { heading: 'Grade-level comparison', head: ['Learning area', ...a.grades.map((g) => `Grade ${g}`), 'SD'], rows: a.compare.map((r) => [r.subj, ...a.grades.map((g) => v(r.mps[g])), v(r.sd)]), note: a.gradeLine },
  ] : []
  return { title: 'CONSOLIDATED ANALYSIS', landscape: false, lines: [[periodText, year && `S.Y. ${year}`].filter(Boolean).join(' · ')], sections, note: 'SD = standard deviation of the learning area\'s MPS across the grade levels.' }
}
