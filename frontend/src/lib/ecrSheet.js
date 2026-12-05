// s31: one table shape of the class record, shared by the printed page and the Excel file.
// table = { head: [[{ t, cs, rs }]], body: [{ band } | { cells: [text | number] }], widths: [characters] }
import { EXAM_NAMES, ECR_TERMS, compsOf, columnHps, termRows, finalRows, groupRows, gradeSummary, descriptorOf } from './ecr.js'

const blank = (v) => (v === null || v === undefined ? '' : v)

// Boys then girls, each with a band row and its own numbering.
export function bandRows(rows, cellsOf, width) {
  const out = []
  for (const [label, list] of [['MALE', rows.filter((r) => r.learner.sex === 'M')], ['FEMALE', rows.filter((r) => r.learner.sex === 'F')], ['SEX NOT SET', rows.filter((r) => r.learner.sex !== 'M' && r.learner.sex !== 'F')]]) {
    if (!list.length) continue
    out.push({ band: label, width })
    list.forEach((r, i) => out.push({ cells: cellsOf(r, i + 1), id: r.learner.id }))
  }
  return out
}

// Columns of the exams a subject uses (Field exposure has only the Term Exam).
export const examCols = (rec) => [0, 1, 2].filter((i) => rec.split[i] > 0)
export const compCols = (rec, term, comp) => (comp === 'ex' ? examCols(rec) : rec.terms[term].cols[comp].map((_, i) => i))
export const shownComps = (rec) => compsOf(rec).filter((_, c) => rec.weights[c] > 0)

export function termTable({ rec, term, learners, testsById, scoreBy, schoolYear, name }) {
  const comps = shownComps(rec)
  const w = (key) => rec.weights[compsOf(rec).findIndex((c) => c.key === key)]
  const top = [{ t: 'No.', rs: 3 }, { t: "LEARNER'S NAME", rs: 2 }]
  const mid = []
  const hps = [{ t: 'Highest Possible Score' }]
  const widths = [5, 34]
  for (const c of comps) {
    const cols = compCols(rec, term, c.key)
    const calc = c.key === 'ex' ? ['PS', 'WS'] : ['Total', 'PS', 'WS']
    top.push({ t: `${c.label.toUpperCase()} (${w(c.key)}%)`, cs: cols.length + calc.length })
    for (const i of cols) mid.push({ t: c.key === 'ex' ? EXAM_NAMES[i] : String(i + 1) })
    for (const k of calc) mid.push({ t: k })
    const maxes = cols.map((i) => columnHps(rec.terms[term].cols[c.key][i], testsById))
    for (const m of maxes) { hps.push({ t: m || '' }); widths.push(5) }
    if (c.key !== 'ex') hps.push({ t: maxes.reduce((n, m) => n + m, 0) || '' })
    hps.push({ t: 100 }, { t: `${w(c.key)}%` })
    for (let k = 0; k < calc.length; k++) widths.push(7)
  }
  top.push({ t: 'Initial Grade', rs: 3 }, { t: 'Term Grade', rs: 3 }, { t: 'Descriptor', rs: 3 })
  widths.push(9, 9, 14)
  const rows = termRows(rec, term, learners, testsById, scoreBy, schoolYear)
  const body = bandRows(rows, (r, no) => {
    const cells = [no, name(r.learner)]
    for (const c of comps) {
      const p = r.parts[c.key]
      for (const i of compCols(rec, term, c.key)) { const e = p.entries[i]; cells.push(e.mark && e.mark !== 'no key' ? e.mark : blank(e.value)) }
      if (c.key !== 'ex') cells.push(blank(p.total))
      cells.push(blank(p.ps), blank(p.ws))
    }
    cells.push(blank(r.initial), blank(r.grade), r.descriptor)
    return cells
  }, widths.length)
  return { head: [top, mid, hps], body, widths, rows, summary: gradeSummary(rows) }
}

export function finalTable({ rec, learners, testsById, scoreBy, schoolYear, name }) {
  const used = ECR_TERMS.filter((t) => rec.termsUsed.includes(t))
  const head = [[{ t: 'No.' }, { t: "LEARNER'S NAME" }, ...used.map((t) => ({ t: `Term ${t}` })), { t: 'Final Grade' }, { t: 'Descriptor' }, { t: 'Remarks' }]]
  const widths = [5, 34, ...used.map(() => 10), 12, 16, 18]
  const rows = finalRows(rec, learners, testsById, scoreBy, schoolYear)
  const body = bandRows(rows, (r, no) => [no, name(r.learner), ...used.map((t) => blank(r.terms[Number(t) - 1])), blank(r.grade), r.descriptor, r.remarks], widths.length)
  return { head, body, widths, rows, summary: gradeSummary(rows) }
}

// A subject graded in parts. term = '1' | '2' | '3' (each part's grade and the combined one) or 'final'.
export function groupTable({ rec, partRecs, term, learners, testsById, scoreBy, schoolYear, name }) {
  const all = groupRows(rec, partRecs, learners, testsById, scoreBy, schoolYear)
  const final = term === 'final'
  const used = ECR_TERMS.filter((t) => rec.termsUsed.includes(t))
  const i = Number(term) - 1
  const rows = final ? all : all.map((r) => ({ ...r, grade: r.terms[i], descriptor: descriptorOf(r.terms[i]) }))
  const labels = final ? used.map((t) => `Term ${t}`) : partRecs.map((p) => p.subject)
  const head = [[{ t: 'No.' }, { t: "LEARNER'S NAME" }, ...labels.map((t) => ({ t })), { t: final ? 'Final Grade' : `${rec.subject} Term Grade` }, { t: 'Descriptor' }, ...(final ? [{ t: 'Remarks' }] : [])]]
  const widths = [5, 34, ...labels.map((l) => Math.max(10, l.length + 2)), 16, 16, ...(final ? [18] : [])]
  const body = bandRows(rows, (r, no) => [no, name(r.learner), ...(final ? used.map((t) => blank(r.terms[Number(t) - 1])) : r.parts.map((p) => blank(p[i]))), blank(r.grade), r.descriptor, ...(final ? [r.remarks] : [])], widths.length)
  return { head, body, widths, rows, summary: gradeSummary(rows) }
}

// Rows of the descriptor summary under a sheet.
export const summaryRows = (summary) => [
  ['Descriptor', summary.scaleLabel || 'Scale', 'Male', 'Female', 'Total'],
  ...summary.counts.map((d) => [d.label, d.range, ...d.n]),
  ...(summary.average ? [['Average grade', '', ...summary.average.map(blank)]] : []), // the descriptive record (s31b) has no average
]

export const compsOfWeight = (rec, key) => rec.weights[compsOf(rec).findIndex((c) => c.key === key)]

// ecrprev: the words printed in the header of the class record (the ECR2026 look).
const TERM_WORDS = { 1: 'FIRST TERM', 2: 'SECOND TERM', 3: 'THIRD TERM' }
export const levelOf = (grade) => { const n = Number(grade); return n >= 11 ? 'Senior High School' : n >= 7 ? 'Junior High School' : 'Elementary School' }
export const printMeta = ({ grade, classText, subject, year, teacher, tab, parts = [], finalLabel = 'FINAL GRADES' }) => ({
  level: levelOf(grade),
  term: tab === 'final' ? finalLabel : TERM_WORDS[tab] || `TERM ${tab}`,
  classText,
  subject: parts.length > 1 ? `${subject} (average of ${parts.join(', ')})` : subject,
  teacher: teacher || '',
  year,
})

const CALC_HEADS = new Set(['Total', 'PS', 'WS'])
// ecrprev S8: the numeric term sheet has fixed column widths: every raw score column the same, the calculated columns (Total, PS, WS) the same,
// Initial grade and Term grade narrow, the descriptor sized for its longest word, and the name column takes whatever is left.
export const RAW_MM = 7
export const CALC_MM = 10.5
export const GRADE_MM = 12
export const DESC_MM = 24
export function gridWidths(head, width) {
  const tall = head.length === 3 && head[0][0]?.t === 'No.' && head[0][0].rs === 3
  if (!tall) return null
  const mid = head[1]
  const cols = [{ mm: 7 }, { mm: 0 }] // No., name (0 = takes the rest)
  mid.forEach((h) => cols.push({ mm: CALC_HEADS.has(h.t) ? CALC_MM : RAW_MM }))
  for (let c = 2 + mid.length; c < width; c++) cols.push({ mm: c === width - 1 ? DESC_MM : GRADE_MM })
  return cols
}

