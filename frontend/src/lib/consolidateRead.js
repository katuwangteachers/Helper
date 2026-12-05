// Consolidator s2: reads one test-result template file (.xlsx / .xlsm) a teacher sent, and returns one small record per sheet.
// Two layouts are known (both read by their LABELS, not by fixed cells, because the copies differ by a row or a column):
//   "MPS sheet"   : labels in column K, values in L ("Highest Possible Score" ...), the learning competencies under a "LC #" row (Sta. Ines TEST RESULT).
//   "Term exam"   : labels in column J, values in K, the score bands at "MASTERY LEVEL", the competencies under "Item Placement".
// Numbers that a template could not calculate (#NAME?, empty) are left out, and the mean and MPS are worked out again from the cases, the
// total score and the highest possible score, so a copy that never recalculated still gives right figures.
import { readXlsx } from './xlsx.js'
import { openZip } from './zip.js'

const NUM = /^-?\d+(?:\.\d+)?$/
const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const num = (v) => (NUM.test(String(v ?? '').trim()) ? Number(v) : null)
const r2 = (n) => (n === null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100)
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
const GENERIC_SHEET = /^\s*(?:correct response|test result|mps|sheet\d*)\s*$/i
const ORDINAL = { first: '1', second: '2', third: '3', fourth: '4', '1st': '1', '2nd': '2', '3rd': '3', '4th': '4', diagnostic: 'D', diagnotic: 'D', diagnosis: 'D' }

export const MAX_FILE_BYTES = 12 * 1024 * 1024

// "9-MULAWIN", "10 - narra" -> "9 - MULAWIN", "10 - NARRA"; anything else is kept as typed
export function cleanSection(raw) {
  const s = cut(raw, 40).replace(/^(?:grade|year)\s*(?=\d)/i, '')
  const m = /^(\d{1,2})\s*[-–]\s*(.+)$/.exec(s)
  return m ? `${m[1]} - ${m[2].toUpperCase()}` : s.toUpperCase()
}
// the section a SHEET NAME points to: "Term Exam (IP)APITONG)" -> "APITONG", "8 - KAMAGONG_Mat" -> "8 - KAMAGONG", "NON-IP MATHEMATICS _SEC" -> '' (that is the subject, not a section)
export function sectionFromSheetName(name, subject = '') {
  const left = String(name || '').replace(/term\s*exam(?:ination)?/gi, ' ').replace(/non[\s-]*ip/gi, ' ').replace(/(^|[^a-z])ip(?![a-z])/gi, ' ')
    .replace(/_\s*(mat|gen|sec|ip)\b/gi, ' ').replace(/[()_]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!left || !/[a-z]/i.test(left)) return ''
  const subj = norm(subject)
  const words = norm(left).split(' ').filter((w) => !/^\d{1,2}$|^-$/.test(w))
  if (!words.length || words.every((w) => subj.includes(w))) return '' // only subject words
  return cleanSection(left)
}
export const gradeOf = (section) => /^(\d{1,2})\s*-/.exec(section || '')?.[1] || ''

// "SECOND QUARTER TEST RESULT", "Second Term Term Examination (IP)" -> { n: '2', word: 'Quarter' | 'Term', text }
export function readPeriod(raw) {
  const text = cut(raw, 60)
  const low = text.toLowerCase()
  let n = ''
  const digit = /\b(?:term|quarter|qtr)\s*([1-4])\b/.exec(low) // "Term 2 Examination"
  if (digit) n = digit[1]
  else for (const [w, v] of Object.entries(ORDINAL)) if (new RegExp(`\\b${w}\\b`).test(low)) { n = v; break }
  const word = /quarter/.test(low) ? 'Quarter' : /term/.test(low) ? 'Term' : n === 'D' ? 'Diagnostic' : ''
  return { n, word, text }
}

// IP or Non-IP from a sheet name or a subject line
export function ipOf(...texts) {
  const t = texts.join(' ').toUpperCase()
  if (/NON[\s-]*IP/.test(t)) return 'Non-IP'
  if (/(^|[^A-Z])IP([^A-Z]|$)/.test(t)) return 'IP'
  return ''
}

const find = (rows, test, from = 0, to = rows.length) => {
  for (let r = from; r < Math.min(to, rows.length); r++) {
    const row = rows[r] || []
    for (let c = 0; c < row.length; c++) if (row[c] !== undefined && test(norm(row[c]), row[c])) return { r, c }
  }
  return null
}
const at = (rows, r, c) => String(rows[r]?.[c] ?? '').trim()
// the next filled cell going down a column (within `gap` rows)
const below = (rows, r, c, gap = 3) => { for (let i = 1; i <= gap; i++) { const v = at(rows, r + i, c); if (v) return v } return '' }
const above = (rows, r, c, gap = 3) => { for (let i = 1; i <= gap; i++) { const v = at(rows, r - i, c); if (v) return v } return '' }


// the "Highest Possible Score" label that has its number to the right (column C of the MPS sheet has the same words as a table heading)
function findHps(rows) {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const row = rows[r] || []
    for (let c = 0; c < row.length; c++) if (norm(row[c]) === 'highest possible score' && c >= 4 && num(row[c + 1]) !== null) return { r, c }
  }
  return null
}

function headerOf(rows, labelCol) {
  const out = { period: readPeriod(''), subject: '', section: '' }
  const sec = find(rows, (n) => n === 'year - section' || n === 'year-section', 0, 40)
  const col = sec ? sec.c : labelCol
  const inn = find(rows, (n) => n === 'in', 0, 30)
  if (inn && inn.c === col) {
    out.period = readPeriod(above(rows, inn.r, col, 2))
    out.subject = cut(below(rows, inn.r, col, 2), 60)
  }
  if (sec) out.section = cleanSection(above(rows, sec.r, sec.c, 2))
  // a sheet made by the Builder before it had a Subject: the title (\"Mathematics Lawaan\") says it, less the section
  if (!out.subject && inn && inn.c === col && out.section) {
    const secWords = new Set(out.section.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
    out.subject = cut(above(rows, inn.r, col, 2).split(/\s+/).filter((w) => { const k = w.toLowerCase().replace(/[^a-z0-9]/g, ''); return k && !secWords.has(k) && !/^(?:term|quarter|examination|exam|test|\d+)$/.test(k) }).join(' '), 60)
  }
  // the grade level comes from what is written in the sheet: the grade of its "Year - Section" cell, else a "Grade 7" cell in its header; never from the sheet or file name
  out.grade = gradeOf(out.section) || (/^grade\s*(\d{1,2})\b/i.exec(rows.slice(0, 40).flat().map((v) => String(v ?? '').trim()).find((v) => /^grade\s*\d{1,2}\b/i.test(v)) || '') || [])[1] || ''
  return out
}

function signOf(rows) {
  const p = find(rows, (n) => /^prepared by:?$/.test(n), 0, 90)
  if (!p) return { by: '', role: '' }
  const by = below(rows, p.r, p.c, 3)
  const at1 = find(rows, (n) => n === norm(by), p.r + 1, p.r + 4)
  return { by: cut(by, 60), role: cut(at1 ? below(rows, at1.r, at1.c, 1) : '', 40) }
}

const figures = (hps, n, tot, hso, lso, cachedMps) => {
  const mean = n && tot !== null ? tot / n : null
  const mps = mean !== null && hps ? (mean / hps) * 100 : null
  const out = { hps, hso, lso, n, tot, mean: r2(mean), mps: r2(mps) }
  if (mps !== null && cachedMps !== null && Math.abs(cachedMps - mps) > 0.5) out.warn = 'MPS in the file differs from the one worked out from its cases and total score.'
  return out
}

function competencies(rows, headRow, cols, n) {
  const out = []
  for (let r = headRow + 1; r < Math.min(rows.length, headRow + 45); r++) {
    const row = rows[r] || []
    const first = at(rows, r, cols.no)
    if (/nothing follows/i.test(row.join(' '))) break
    const items = num(row[cols.items]), score = num(row[cols.score])
    const text = cut(at(rows, r, cols.text), 150)
    if (items === null && score === null) continue
    const hasScore = score !== null && items
    out.push({ no: cut(first, 12), t: text, i: items, s: score, p: hasScore && n ? r2((score / (items * n)) * 100) : null })
  }
  return out
}

// The CORRECT RESPONSE ladder of the DepEd TR sheet (columns B to G, left of the labels): B = the score (the rows also number the items 1..N),
// C = Frequency (learners with that score), E = No. of Correct Response (learners who got item B right). Found by its "No. of Correct Response" heading;
// when column B has no numbers, the template's fixed place is used (score s on row 63 - s). Returns [[score, f, e]] for rows that have a figure.
function readLadder(rows, n) {
  const head = find(rows, (x) => /^no\.? of correct responses?$/.test(x), 0, 15)
  if (!head || head.c > 7) return null
  const out = []
  let sumF = 0, anyE = false
  for (let r = head.r + 1; r < Math.min(rows.length, head.r + 75); r++) {
    const b = num(at(rows, r, 1))
    const score = b !== null ? b : 62 - r // 0-based row r is sheet row r + 1: score = 63 - (r + 1)
    if (/^total/i.test(at(rows, r, 1)) || /^total/i.test(at(rows, r, 2))) break
    const f = num(at(rows, r, head.c - 2)), e = num(at(rows, r, head.c))
    if (score < 0 || score > 200 || (f === null && e === null)) continue
    if (f) sumF += f
    if (e !== null) anyE = true
    if (f || e) out.push([score, f || 0, e === null ? null : e])
  }
  if (!out.length) return null
  return { lad: out, ladWarn: n && sumF !== n ? `The frequencies add up to ${sumF}, not the ${n} cases.` : '', hasE: anyE }
}

function readMpsSheet(name, rows) {
  const hp = findHps(rows)
  if (!hp || hp.c < 10) return null // label in column K or further right
  const L = hp.c + 1
  const val = (label) => { const p = find(rows, (n) => n === label, 0, 60); return p ? at(rows, p.r, L) : '' }
  const h = headerOf(rows, hp.c)
  const hps = num(at(rows, hp.r, hp.c + 1)), n = num(val('total cases')), tot = num(val('total no. of correct responses'))
  const f = figures(hps, n, tot, num(val('highest score obtained')), num(val('lowest score obtained')), num(val('mean/no. of items x100')))
  const lcHead = find(rows, (x) => x === 'lc #', 40, 140)
  let lcs = []
  if (lcHead) {
    const cell = (label) => { const p = find(rows, (x) => x === label, lcHead.r, lcHead.r + 1); return p ? p.c : -1 }
    const cols = { no: 1, text: cell('learning competencies'), items: cell('total test items'), score: cell('total score') }
    cols.no = cell('lc #')
    if (cols.items >= 0 && cols.score >= 0) lcs = competencies(rows, lcHead.r, { ...cols, text: cols.text < 0 ? 2 : cols.text }, f.n)
  }
  return { family: 'mps', h, f, lcs, bands: null, sign: signOf(rows), ladder: readLadder(rows, f.n) }
}

function readTermSheet(name, rows) {
  const hp = findHps(rows)
  if (!hp || hp.c >= 10) return null // label in column J or further left
  const K = hp.c + 1
  const val = (label) => { const p = find(rows, (n) => n === label, 0, 60); return p ? at(rows, p.r, K) : '' }
  const h = headerOf(rows, hp.c)
  const hps = num(at(rows, hp.r, hp.c + 1)), n = num(val('total cases')), tot = num(val('total no. of correct responses'))
  const f = figures(hps, n, tot, num(val('highest score obtained')), num(val('lowest score obtained')), num(val('mean/no. of items x100')))
  // the seven mastery bands (Mastered ... Absolutely No Mastery): number of learners in each
  let bands = null
  const bh = find(rows, (x) => x === 'mastery level for test results', 40, 120)
  if (bh) {
    const first = find(rows, (x) => x === 'mastered', bh.r, bh.r + 8)
    if (first) {
      const cc = find(rows, (x) => x === 'cases', bh.r, bh.r + 4)
      const col = cc ? cc.c : 7
      bands = Array.from({ length: 7 }, (_, i) => num(rows[first.r + i]?.[col]))
      if (bands.some((b) => b === null)) bands = null
    }
  }
  const ih = find(rows, (x) => x === 'item placement', 60, 140)
  let lcs = []
  if (ih) {
    const cell = (label) => { const p = find(rows, (x) => x === label, ih.r, ih.r + 1); return p ? p.c : -1 }
    const cols = { no: cell('item placement'), items: cell('total test items'), score: cell('total score'), text: cell('learning competencies') }
    if (cols.items >= 0 && cols.score >= 0) lcs = competencies(rows, ih.r, { ...cols, text: cols.text < 0 ? 8 : cols.text }, f.n)
  }
  return { family: 'term', h, f, lcs, bands, sign: signOf(rows), ladder: readLadder(rows, f.n) }
}

export class ConsolidateReadError extends Error {
  constructor(code) { super(code); this.name = 'ConsolidateReadError'; this.code = code } // XLSB | OLD | NOT_XLSX | BIG
}

// -> { reports: [record], skipped: [{ sheet, why }], ignored: n }   why: 'empty' (no scores in it yet) | 'unclear' (not a layout this reader knows)
export async function readConsolidateFile(buf, fileName = '') {
  const size = buf?.byteLength ?? buf?.length ?? 0
  if (size > MAX_FILE_BYTES) throw new ConsolidateReadError('BIG')
  let sheets
  try {
    if (/\.xlsb$/i.test(fileName)) throw new ConsolidateReadError('XLSB')
    if (/\.xls$/i.test(fileName)) throw new ConsolidateReadError('OLD')
    try { if (openZip(buf).has('xl/workbook.bin')) throw new ConsolidateReadError('XLSB') } catch (e) { if (e instanceof ConsolidateReadError) throw e; throw new ConsolidateReadError('OLD') }
    sheets = await readXlsx(buf)
  } catch (e) {
    if (e instanceof ConsolidateReadError) throw e
    throw new ConsolidateReadError('NOT_XLSX')
  }
  const reports = [], skipped = []
  let ignored = 0
  for (const { name, rows } of sheets) {
    const rec = readMpsSheet(name, rows) || readTermSheet(name, rows)
    if (!rec) { ignored++; continue } // REF, INPUT and blank spare sheets
    let { h, f } = rec
    let note = ''
    // totals the template could not calculate (Total Cases 0, #DIV/0!) but the score frequencies are filled in: work them out from the frequencies
    if ((!f.n || f.tot === null) && rec.ladder) {
      const used = rec.ladder.lad.filter((x) => x[1] > 0)
      const n = used.reduce((t, x) => t + x[1], 0), tot = used.reduce((t, x) => t + x[0] * x[1], 0)
      if (n > 0) {
        f = figures(f.hps, n, tot, f.hso, f.lso, null)
        rec.ladder = { ...rec.ladder, ladWarn: '' }
        note = 'Cases and total score were worked out from the score frequencies because the file did not calculate them.'
      }
    }
    if (!f.n || f.tot === null) { skipped.push({ sheet: cut(name, 40), why: 'empty' }); continue }
    // the sheet name wins when the header still shows another section (a copied sheet whose header was not changed) or has none
    const named = GENERIC_SHEET.test(name) ? '' : sectionFromSheetName(name, h.subject) // the sheets Katuwang writes are named by what they hold, not by the section
    if (named) {
      const g = h.grade // grade from the sheet's content only
      const nameOnly = named.replace(/^\d{1,2}\s*-\s*/, '')
      const headName = h.section.replace(/^\d{1,2}\s*-\s*/, '')
      if (!h.section || (norm(headName) !== norm(nameOnly) && !norm(name).includes(norm(headName)))) {
        const was = h.section
        h = { ...h, section: g ? `${g} - ${nameOnly}` : nameOnly }
        if (was) note = (note ? note + ' ' : '') + `Section taken from the sheet name; the header said ${was}.`
      }
    }
    if (h.section && !gradeOf(h.section) && h.grade) h = { ...h, section: `${h.grade} - ${h.section}` }
    if (!h.section || !h.subject) { skipped.push({ sheet: cut(name, 40), why: 'unclear' }); continue }
    const ip = ipOf(name, h.subject, h.period.text) || ipOf(String(fileName || '').replace(/\.[a-z0-9]+$/i, '').match(/[-\s_](non[\s_-]*ip|ip)$/i)?.[1] || '') // a file saved for one group: "... - IP.xlsx"
    // the template's HSO / LSO cells show #NAME? when the file was never recalculated: take them from the score ladder (frequency of every score) instead
    if (rec.ladder && !rec.ladder.ladWarn) {
      const got = rec.ladder.lad.filter((x) => x[1] > 0).map((x) => x[0])
      if (got.length) { if (f.hso === null) { f.hso = Math.max(...got); f.fromLadder = true } if (f.lso === null) { f.lso = Math.min(...got); f.fromLadder = true } }
    }
    const rep = {
      sec: h.section, subj: h.subject.replace(/^(non[\s-]*ip|ip)\s+/i, '').toUpperCase(), ip, per: { n: h.period.n, w: h.period.word, x: h.period.text },
      by: rec.sign.by, role: rec.sign.role, sheet: cut(name, 40), fam: rec.family,
      hps: f.hps, hso: f.hso, lso: f.lso, n: f.n, tot: f.tot, mean: f.mean, mps: f.mps, lcs: rec.lcs,
    }
    if (rec.bands) rep.bands = rec.bands
    if (rec.ladder) { rep.lad = rec.ladder.lad; if (rec.ladder.hasE) rep.hasE = true; if (rec.ladder.ladWarn) rep.ladWarn = rec.ladder.ladWarn }
    if (f.warn) rep.warn = f.warn
    if (note) rep.note = note
    if (f.fromLadder) rep.hsoNote = 'Highest and lowest score were worked out from the score frequencies because the file did not calculate them.'
    reports.push(rep)
  }
  return { reports, skipped, ignored }
}

// What a file holds, read from its reports, so the file list can say it (the file name is only what the teacher typed).
// -> { teachers: [..], grades: ['7', '8'], sections: ['7 - ACACIA', ..], subjects: [..], periods: [..] }
export function describeFile(reports) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean))]
  const secs = uniq((reports || []).map((r) => r.sec)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return {
    teachers: uniq((reports || []).map((r) => r.by)),
    sections: secs,
    grades: uniq(secs.map(gradeOf)).sort((a, b) => Number(a) - Number(b)),
    subjects: uniq((reports || []).map((r) => r.subj)),
    periods: uniq((reports || []).map((r) => (r.per?.n ? `${r.per.w || ''} ${r.per.n}`.trim() : r.per?.x))),
  }
}
