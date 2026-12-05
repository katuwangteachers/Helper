// Consolidator s3: the imported reports (one per sheet) -> one consolidated report. Pure functions, no screen, no storage.
// Choices made while the answers to the s2 questions are still open (each is one line to change):
//   - the same section + subject + IP + period sent in two files: the NEWEST import is kept (DEDUPE), the older one is counted in `dupes`
//   - "_Mat" and "_IP" sheets are shown as they are read: separate rows, the IP chip tells them apart; nothing is merged across IP / Non-IP
//   - a group's MPS is pooled by learner: the mean of every learner's percentage, so sheets with a different highest possible score weigh fairly
import { gradeOf } from './consolidateRead.js'
import { levelOf } from './mps.js'

export const DEDUPE = true
const r2 = (n) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 100) / 100)
const secKey = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })

// Term 1 and Quarter 1 are the same period: the key is the number only, and the word (Quarter / Term) is picked on screen
export const periodKey = (p) => (p?.n ? `n|${p.n}` : `x|${p?.x || ''}`)
export const periodLabel = (p, word = '') => (p?.n === 'D' ? 'Diagnostic' : p?.n ? `${word || p.w || ''} ${p.n}`.trim() : p?.x || '')

// files: [{ id, name, at, reports }] -> flat list of reports with their file and the grade; newest import wins a duplicate
export function flatten(files, dedupe = DEDUPE) {
  const all = []
  for (const f of files || []) for (const r of f.reports || []) all.push({ ...r, file: f.name, at: f.at, grade: gradeOf(r.sec) })
  all.sort((a, b) => String(b.at).localeCompare(String(a.at)))
  if (!dedupe) return { reports: all, dupes: 0 }
  const seen = new Set(), reports = []
  let dupes = 0
  for (const r of all) {
    const k = [r.sec, r.subj, r.ip, periodKey(r.per)].join('|')
    if (seen.has(k)) { dupes++; continue }
    seen.add(k); reports.push(r)
  }
  return { reports, dupes }
}

// the choices on screen: periods, subjects and grades that exist in the reports
export function choices(reports, word = '') {
  const per = new Map(), subj = new Set(), grade = new Set()
  for (const r of reports) { per.set(periodKey(r.per), periodLabel(r.per, word)); subj.add(r.subj); if (r.grade) grade.add(r.grade) }
  return {
    periods: [...per].map(([id, label]) => ({ id, label })).sort((a, b) => secKey(a.id, b.id)),
    subjects: [...subj].sort(),
    grades: [...grade].sort((a, b) => Number(a) - Number(b)),
  }
}

// pooled figures of a set of reports: learners, total score, mean percentage (MPS), highest / lowest score, mastery bands
export function pool(rows) {
  const n = rows.reduce((s, r) => s + (r.n || 0), 0)
  const usable = rows.filter((r) => r.hps && r.n && r.tot !== null && r.tot !== undefined)
  const learners = usable.reduce((s, r) => s + r.n, 0)
  const pct = usable.reduce((s, r) => s + (r.tot / r.hps), 0) // sum of every learner's score share
  const mps = learners ? r2((pct / learners) * 100) : null
  const hps = [...new Set(rows.map((r) => r.hps).filter((x) => x))]
  const hso = rows.map((r) => r.hso).filter((x) => typeof x === 'number'), lso = rows.map((r) => r.lso).filter((x) => typeof x === 'number')
  const withBands = rows.filter((r) => Array.isArray(r.bands))
  const bands = withBands.length ? Array.from({ length: 7 }, (_, i) => withBands.reduce((s, r) => s + (r.bands[i] || 0), 0)) : null
  return { sections: rows.length, n, mps, level: levelOf(mps), mixedHps: hps.length > 1, hps: hps.length === 1 ? hps[0] : null, hso: hso.length ? Math.max(...hso) : null, lso: lso.length ? Math.min(...lso) : null, bands, bandsOf: withBands.length }
}

// one consolidated report: for the chosen period and subject, each grade has its sections (rows) and its pooled total; "all" is every grade together
// ip: '' = every sheet, 'non' = leave the IP sheets out, 'only' = the IP sheets alone (an IP sheet may already be inside the "_Mat" sheet of the same section, so this avoids counting learners twice)
export const ipPass = (r, ip) => (ip === 'non' ? r.ip !== 'IP' : ip === 'only' ? r.ip === 'IP' : true)
export function consolidate(reports, { period = '', subject = '', ip = '' } = {}) {
  const rows = reports.filter((r) => (!period || periodKey(r.per) === period) && (!subject || r.subj === subject) && ipPass(r, ip))
  const byGrade = new Map()
  for (const r of rows) { const g = r.grade || '?'; if (!byGrade.has(g)) byGrade.set(g, []); byGrade.get(g).push(r) }
  const grades = [...byGrade].sort((a, b) => Number(a[0]) - Number(b[0])).map(([grade, list]) => ({
    grade,
    rows: list.sort((a, b) => secKey(a.sec, b.sec) || String(a.ip).localeCompare(String(b.ip))).map((r) => ({ ...r, level: levelOf(r.mps) })),
    total: pool(list),
  }))
  return { grades, total: pool(rows), count: rows.length }
}

// Consolidator s4: the report as a "report document" (lib/reportDoc.js) so the same data is printed and saved as Excel by components/ReportPrint.jsx.
// One section per grade shown: a row per sheet (with the file it came from) and a pooled total row. No IP / Non-IP subtotals: "_Mat" covers everyone in some files and only Non-IP in others.
const LEVEL_NOTE = 'Levels: DepEd mastery scale. 96-100 Mastered, 86-95 Closely approximating mastery, 66-85 Moving towards mastery, 35-65 Low mastery, 15-34 Very low mastery, 0-14 Absolutely no mastery.'
export function consolidateDoc({ grades, subject, periodText, year, mixedNote = false, dupes = 0, all = null }) {
  const v = (x) => (x === null || x === undefined ? '' : x)
  const head = ['Section', 'IP', 'Cases', 'Highest possible score', 'Highest score', 'Lowest score', 'MPS %', 'Level', 'Teacher', 'File']
  const sections = grades.map((g) => ({
    heading: `Grade ${g.grade}`,
    head,
    rows: [
      ...g.rows.map((r) => [r.sec, r.ip || '', r.n, v(r.hps), v(r.hso), v(r.lso), v(r.mps), r.level || '', r.by || '', r.file || '']),
      [`Grade ${g.grade} - all sections`, '', g.total.n, v(g.total.hps), v(g.total.hso), v(g.total.lso), v(g.total.mps), g.total.level || '', '', ''],
    ],
  }))
  if (all && grades.length > 1) sections.push({ heading: 'All grades', head: ['', '', 'Cases', '', '', '', 'MPS %', 'Level'], rows: [['All grades', '', all.n, '', '', '', v(all.mps), all.level || '']] })
  const notes = [LEVEL_NOTE]
  if (mixedNote) notes.push('Sections with a different highest possible score are pooled by each learner\'s percentage.')
  if (dupes) notes.push(`${dupes} ${dupes === 1 ? 'sheet' : 'sheets'} sent twice: only the newest import is counted.`)
  return {
    title: 'CONSOLIDATED TEST RESULTS', landscape: true,
    lines: [[subject, periodText, year && `S.Y. ${year}`].filter(Boolean).join(' · ')],
    sections, note: notes.join(' '),
  }
}

// ---- s5: correct responses and competencies ----
const mastery = (pct) => (pct === null || pct === undefined ? '' : pct > 74 ? 'MASTERED' : pct > 49 ? 'NEARLY MASTERED' : 'NOT MASTERED') // same scale as the TR sheet (lib/trSheet.js)

// Correct responses of a set of reports: for every item 1..N the learners who got it right (summed over the sections), out of the learners of the sections that have that item;
// and the frequency of every score. Sheets whose file had no "No. of Correct Response" figures are counted in `without` and left out of the items.
export function correctResponses(rows) {
  const withE = rows.filter((r) => r.hasE && r.hps && r.n)
  const top = withE.reduce((m, r) => Math.max(m, r.hps), 0)
  const items = []
  for (let k = 1; k <= top; k++) {
    let e = 0, n = 0
    for (const r of withE) { if (k > r.hps) continue; e += (r.lad.find((x) => x[0] === k && x[2] !== null) || [0, 0, 0])[2]; n += r.n }
    const pct = n ? r2((e / n) * 100) : null
    items.push({ k, e, n, pct, text: mastery(pct) })
  }
  const withLad = rows.filter((r) => Array.isArray(r.lad))
  const topS = withLad.reduce((m, r) => Math.max(m, r.hps || 0, ...r.lad.map((x) => x[0])), 0)
  const freq = []
  for (let s = topS; s >= 0; s--) freq.push({ s, f: withLad.reduce((t, r) => t + ((r.lad.find((x) => x[0] === s) || [0, 0])[1] || 0), 0) })
  return { items, freq, used: withE.length, without: rows.length - withE.length, warn: rows.filter((r) => r.ladWarn).length }
}

// Learning competencies of a set of reports: the same competency in several sections is one line (matched by its text, else its LC number);
// total score added up, mean percentage = total score / (items x learners of the sections that have it).
export function competencyPool(rows) {
  const map = new Map()
  for (const r of rows) {
    for (const c of r.lcs || []) {
      const key = String(c.t || '').toLowerCase().replace(/\s+/g, ' ').trim() || `#${c.no}`
      const m = map.get(key) || { no: c.no, t: c.t, i: c.i, s: 0, n: 0, sections: 0 }
      if (c.s !== null && c.s !== undefined && c.i && r.n) { m.s += c.s; m.n += r.n; m.i = Math.max(m.i || 0, c.i) }
      m.sections++
      map.set(key, m)
    }
  }
  return [...map.values()].map((m) => { const pct = m.n && m.i ? r2((m.s / (m.i * m.n)) * 100) : null; return { ...m, pct, text: mastery(pct) } })
}

const shell = (title, subject, periodText, year, grades, note) => ({ title, landscape: false, lines: [[subject, periodText, year && `S.Y. ${year}`].filter(Boolean).join(' · ')], sections: grades, note })
export function correctDoc({ grades, subject, periodText, year }) {
  const sections = []
  for (const g of grades) {
    const c = correctResponses(g.rows)
    sections.push({ heading: `Grade ${g.grade}: correct responses`, head: ['Item', 'No. of correct responses', 'Learners', '% mastery', 'Interpretation'], rows: c.items.map((x) => [x.k, x.e, x.n, x.pct ?? '', x.text]),
      note: c.without ? `${c.without} sheets without correct-response figures are left out.` : '' })
    sections.push({ heading: `Grade ${g.grade}: frequency of scores`, head: ['Score', 'Learners'], rows: c.freq.filter((x) => x.f).map((x) => [x.s, x.f]) })
  }
  return shell('CONSOLIDATED CORRECT RESPONSES', subject, periodText, year, sections, 'Interpretation: above 74% Mastered, 50-74% Nearly Mastered, 49% and below Not Mastered.')
}
export function competencyDoc({ grades, subject, periodText, year }) {
  const sections = grades.map((g) => ({ heading: `Grade ${g.grade}: learning competencies`, head: ['LC', 'Learning competency', 'Items', 'Total score', 'Learners', 'MPS %', 'Interpretation', 'Sections'], rows: competencyPool(g.rows).map((x) => [x.no, x.t, x.i ?? '', x.s, x.n, x.pct ?? '', x.text, x.sections]) }))
  return shell('CONSOLIDATED LEARNING COMPETENCIES', subject, periodText, year, sections, 'MPS % = total score / (items x learners). Interpretation: above 74% Mastered, 50-74% Nearly Mastered, 49% and below Not Mastered.')
}
