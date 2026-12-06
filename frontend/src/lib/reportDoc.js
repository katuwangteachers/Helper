// s27: one small "report document" shape that the item analysis, MPS and competency reports share.
// doc = { title, lines: [text], landscape, sections: [{ heading, head: [text], rows: [[text | number]], note }], note }
// It is printed (components/ReportPrint.jsx) and saved as an Excel .xlsx (docXlsx) from the same data.
import { xlsxFile } from './rosterFiles.js'
import { classLabel } from './classes.js'
import { testName } from './tests.js'
import { countsText } from './itemAnalysis.js'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const colName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)))
const fmt = (v) => (v === null || v === undefined ? '' : v)

export function docXlsx(doc, licensee = '') {
  const rows = [] // each row: array of [value, bold]
  rows.push([[doc.title, true]])
  for (const l of doc.lines || []) rows.push([[l]])
  rows.push([])
  for (const s of doc.sections || []) {
    if (s.heading) rows.push([[s.heading, true]])
    if (s.head?.length) rows.push(s.head.map((h) => [h, true]))
    for (const r of s.rows) rows.push(r.map((v) => [fmt(v)]))
    if (s.note) rows.push([[s.note]])
    rows.push([])
  }
  if (doc.note) rows.push([[doc.note]])
  if (String(licensee || '').trim()) { rows.push([]); rows.push([[`Licensed to: ${String(licensee).trim()}`]]) } // devlock S6
  const width = rows.reduce((n, r) => Math.max(n, r.length), 1)
  const w = Array.from({ length: width }, () => 8)
  for (const r of rows) if (r.length > 1) r.forEach(([v], c) => { w[c] = Math.max(w[c], Math.min(60, String(v ?? '').length + 2)) })
  w[0] = Math.max(w[0], 16)
  const cols = `<cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols>`
  const rowsXml = rows.map((row, r) => `<row r="${r + 1}">${row.map(([v, bold], c) => {
    if (v === '' || v === null || v === undefined) return ''
    const ref = `${colName(c)}${r + 1}`
    return typeof v === 'number' && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${bold ? ' s="1"' : ''}><is><t>${esc(v)}</t></is></c>`
  }).join('')}</row>`).join('')
  return xlsxFile('Report', cols, rowsXml)
}

const info = (test, cls) => [test.subject, cls && classLabel(cls), `Term ${test.term}`, test.schoolYear && `S.Y. ${test.schoolYear}`].filter(Boolean).join(' · ')

export function itemAnalysisDoc({ res, test, cls, rel = null }) {
  const s = res.summary
  return {
    title: 'ITEM ANALYSIS', landscape: true,
    lines: [testName(test), info(test, cls), `${res.papers} checked papers${res.enough ? ` · upper and lower groups of ${res.k} · ${s.keep} keep, ${s.revise} revise, ${s.discard} discard` : ' · too few papers for discrimination and verdicts'}`,
      ...(rel && rel.value !== null ? [`KR-20 reliability ${rel.value.toFixed(2)} (${rel.label}) · mean ${rel.mean} of ${rel.items} items · SD ${rel.sd}`] : [])],
    sections: [{
      head: ['Item', 'Key', 'Difficulty', 'Level', 'Discrimination', 'Level', 'Choices (* = key)', 'Verdict', 'Notes'],
      rows: res.items.map((it) => [it.n, it.key || '', it.p, it.pLabel || '', it.D, it.DLabel || '', countsText(it), it.verdict, it.notes.join(' ')]),
      note: 'Difficulty = share of learners who got the item right. Discrimination = right in the top 27% minus right in the bottom 27%, divided by the group size. Keep: discrimination 0.30 or more and difficulty 0.20 to 0.90. Revise: 0.20 to 0.29, a very easy or very difficult item, or a choice nobody picked. Discard: below 0.20.',
    }],
  }
}

export function mpsDoc({ groups, sel, byLabel, term, pass, year, trend = null, compare = null }) {
  const sections = [{
    heading: `Grouped by ${byLabel.toLowerCase()}`,
    head: [byLabel, 'Papers', 'MPS %', 'Level', 'Passing %', 'Lowest %', 'Highest %'],
    rows: groups.map((g) => [g.label, g.n, g.mps, g.level, g.passRate, g.low, g.high]),
  }]
  if (sel) {
    sections.push({ heading: `Proficiency levels: ${sel.label}`, head: ['Level', 'Score range', 'Papers', 'Share %'], rows: sel.levels.map((l) => [l.label, `${l.range}%`, l.count, l.share]) })
    sections.push({ heading: `Score spread: ${sel.label}`, head: ['Percentage score', 'Papers'], rows: sel.bins.map((b) => [`${b.from}-${b.to}`, b.count]),
      note: `MPS ${sel.mps}% (${sel.level}) · median ${sel.median}% · ${sel.sd !== null ? `SD ${sel.sd} · ` : ''}passing ${sel.passCount} of ${sel.n} (${sel.passRate}%).` })
  }
  if (trend && trend.tests.length > 1) {
    sections.push({ heading: `Trend across tests: ${trend.label}`, head: ['Test', 'Term', 'Papers', 'MPS %', 'Change', 'Passing %'], rows: trend.tests.map((x) => [x.label, `Term ${x.term}`, x.n, x.mps, x.delta === null ? '' : (x.delta > 0 ? `+${x.delta}` : `${x.delta}`), x.passRate]) })
    if (trend.terms.length > 1) sections.push({ heading: 'MPS per term', head: ['Term', 'Papers', 'MPS %', 'Passing %'], rows: trend.terms.map((x) => [`Term ${x.term}`, x.n, x.mps, x.passRate]) })
  }
  if (compare && compare.groups.length > 1) sections.push({ heading: `Sections compared: ${compare.label}`, head: ['Section', 'Papers', 'MPS %', 'Level', 'Passing %'], rows: compare.groups.map((g) => [g.label, g.n, g.mps, g.level, g.passRate]) })
  return {
    title: 'MPS AND PROFICIENCY LEVELS', landscape: false,
    lines: [[year && `S.Y. ${year}`, term === 'all' ? 'All terms' : `Term ${term}`].filter(Boolean).join(' · '), `Passing mark ${pass}% · MPS = mean of the learners' percentage scores`],
    sections,
    note: 'Levels: DepEd mastery scale. 96-100 Mastered, 86-95 Closely approximating mastery, 66-85 Moving towards mastery, 35-65 Low mastery, 15-34 Very low mastery, 0-14 Absolutely no mastery.',
  }
}

export function competencyDoc({ res, cls, term, test, mastery, year }) {
  const sections = [{
    heading: 'Competencies, least mastered first',
    head: ['Competency', 'Code', 'Items', 'Learners', '% correct', 'Below mastery', 'Status'],
    rows: [...res.rows.map((r) => [r.name, r.code, r.items, r.learners, r.pct, r.below.length, r.mastered ? 'Mastered' : r.first ? 'Reteach first' : 'Reteach']),
      ...(res.untagged ? [[res.untagged.name, '', res.untagged.items, res.untagged.learners, res.untagged.pct, res.untagged.below.length, '']] : [])],
    note: '% correct = right answers divided by answers given on the items of that competency. Mastered = at or above the mastery mark. Reteach first = the three lowest competencies under the mark.',
  }]
  if (res.intervention.length) sections.push({ heading: 'Intervention list', head: ['Learner', 'Below mastery in', 'Competencies (lowest first)'],
    rows: res.intervention.map((e) => [e.name, e.count, e.list.map((c) => `${c.name} ${c.pct}%`).join('; ')]) })
  return {
    title: 'COMPETENCY REPORT', landscape: true,
    lines: [[cls && classLabel(cls), test ? testName(test) : 'All tests', term === 'all' ? 'All terms' : `Term ${term}`, year && `S.Y. ${year}`].filter(Boolean).join(' · '), `${res.papers} checked papers · mastery mark ${mastery}%`],
    sections,
  }
}
