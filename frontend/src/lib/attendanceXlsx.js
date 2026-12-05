// attendance S8: the attendance record of one class and month as an Excel .xlsx (export), and the same file read back (import).
// Same table and styles as the class record download (lib/ecrXlsx.js). Layout: title and info lines, then the grid
//   No. | LEARNER'S NAME | one column per school weekday (day number, weekday letter) | Absent | Tardy | Remarks
// a cell holds A (absent), L (late), or nothing (present). A no-class day holds "-" in every learner row.
import { ecrWorkbook } from './ecrXlsx.js'
import { readXlsx } from './xlsx.js'
import { matchLearners } from './ecrImport.js'
import { MONTH_NAMES, monthDays, monthLabel } from './attendance.js'

export const OFF_CELL = '-'
const SUMMARY = [
  ['Registered learners', 'enrolled', ''], ['Absences', 'absent', ''], ['Tardies', 'late', ''],
  ['Average daily attendance', 'ada', ''], ['Percentage of attendance', 'pct', '%'], ['Absent 5 school days in a row', 'five', ''],
]
const text = (v) => String(v ?? '').replace(/[\s ]+/g, ' ').trim()
const pad = (n) => String(n).padStart(2, '0')

// ---- export ----
// table = attendanceTable(...); meta = { classText, month ('YYYY-MM'), teacher, year, schoolName, schoolHead }
export function attendanceXlsx({ table, meta }) {
  const off = new Set(table.days.filter((x, i) => table.head[0][2 + i]?.off).map((x) => x.day))
  const body = table.body.map((r) => (r.band ? r : { ...r, cells: r.cells.map((v, c) => (c >= 2 && c < 2 + table.days.length && off.has(table.days[c - 2].day) ? OFF_CELL : v)) }))
  const summaryLines = [
    ['Summary', 'Male', 'Female', 'Total'],
    ...SUMMARY.map(([label, k, suffix]) => [label, ...table.summary[k].map((v) => `${v}${suffix}`)]),
  ]
  const label = monthLabel(meta.month)
  return ecrWorkbook([{
    name: label || 'Attendance',
    title: 'DAILY ATTENDANCE REPORT OF LEARNERS (SCHOOL FORM 2)',
    lines: [meta.schoolName || '', `Class: ${meta.classText}`, `Month: ${label}`, `Teacher: ${meta.teacher || '________'}`, `School days: ${table.summary.schoolDays}`, `S.Y. ${meta.year}`],
    table: { ...table, body, summaryLines },
    sign: ['I certify that this is a true and correct report.', '', `${meta.teacher || '______________________'} (Teacher)`, '', 'Attested by:', '', `${meta.schoolHead || '______________________'} (School head)`],
  }])
}

// ---- import ----
// "December 2026" (or "Month: December 2026") -> '2026-12'; anything else -> ''.
export function monthOf(...labels) {
  for (const l of labels) {
    for (const m of text(l).matchAll(/([A-Za-z]{3,})\.?\s+(\d{4})/g)) {
      const i = MONTH_NAMES.findIndex((n) => n.toLowerCase() === m[1].toLowerCase() || (m[1].length === 3 && n.toLowerCase().startsWith(m[1].toLowerCase())))
      if (i >= 0) return `${m[2]}-${pad(i + 1)}`
    }
  }
  return ''
}
const isOff = (v) => /^[-–—]$/.test(text(v)) // a no-class day (Katuwang's file "-", the SF2 template "—")
export const markOf = (v) => {
  const t = text(v).toUpperCase()
  if (t === 'A' || t === 'ABSENT' || t === 'ABS' || t === 'X' || t === '✗' || t === '✘' || t === '✕') return 'A' // ✗ is the SF2 mark
  if (t === 'L' || t === 'LATE' || t === 'TARDY' || t === '/') return 'L' // / is the SF2 mark for tardy
  return ''
}
const BANDS = /^(male|female|sex not set)$/i

// One sheet's rows -> { month, classText, days: [{ col, d }], learners: [{ name, marks: { d: 'A' | 'L' }, cells: { d: text } }], offDays: [d] } or null when it is not an attendance grid.
export function parseAttendanceSheet(name, rows) {
  const at = (r, c) => text(rows[r]?.[c])
  let h = -1, nc = -1
  for (let r = 0; r < Math.min(rows.length, 40) && h < 0; r++) {
    for (let c = 0; c < (rows[r] || []).length; c++) if (/^learner/i.test(at(r, c))) { h = r; nc = c; break }
  }
  if (h < 0) return null
  // the day numbers are on the heading row (Katuwang's file) or one or two rows below it (the SF2 template)
  let days = [], dr = h
  for (let k = h; k <= h + 2 && days.length < 5; k++) {
    days = []; dr = k
    for (let c = nc + 1; c < (rows[k] || []).length; c++) {
      const v = at(k, c)
      if (/^\d{1,2}$/.test(v) && +v >= 1 && +v <= 31) days.push({ col: c, d: +v })
      else if (days.length) break
    }
  }
  if (days.length < 5) return null
  const info = rows.slice(0, h + 3).flat().map(text).filter(Boolean)
  const classText = (info.map((l) => /^class:\s*(.+)$/i.exec(l)?.[1]).find(Boolean)) || ''
  const month = monthOf(name, ...info.filter((l) => /^month:/i.test(l)), ...info)
  const learners = []
  for (let r = dr + 1; r < rows.length; r++) {
    const row = rows[r] || []
    if (!row.some((v) => text(v))) continue // empty seats of the SF2 template
    // the name is in the "Learner's name" column; in the SF2 template that column holds the number and the name is the next one
    const who = at(r, nc) && !/^\d+$/.test(at(r, nc)) ? at(r, nc) : at(r, nc + 1)
    if (/^(summary|guidelines|i certify)/i.test(who)) break // what follows the grid
    if (!who || BANDS.test(who) || /total per day|^combined total/i.test(who)) continue
    if (days.every((x) => /^(m|t|w|th|f)$/i.test(at(r, x.col)) || !at(r, x.col))) continue // the weekday row
    const marks = {}, cells = {}
    for (const x of days) { const m = markOf(at(r, x.col)); if (m) marks[x.d] = m; cells[x.d] = at(r, x.col) }
    learners.push({ name: who, marks, cells })
  }
  const offDays = learners.length ? days.filter((x) => learners.every((l) => isOff(l.cells[x.d]))).map((x) => x.d) : []
  return { name, month, classText, days, learners, offDays }
}

// The file -> { name, sheets: [parsed sheets] }. Throws a short message the dialog can show.
export async function readAttendanceFile({ name, buffer }) {
  let book
  try { book = await readXlsx(buffer) } catch { throw new Error('That is not an Excel .xlsx file.') }
  const sheets = book.map((s) => parseAttendanceSheet(s.name, s.rows)).filter(Boolean)
  if (!sheets.length) throw new Error('No attendance grid found in that file. Use the file from "Download (Excel .xlsx)".')
  return { name, sheets }
}

// What importing a parsed sheet would change. Pure: the page applies `offs` first, then `marks`.
//   learners: the learners of the open class; current: { marks, off } of the open month; outside: { day: '' } days outside the school year; lock(id, day)
export function planAttendanceImport({ sheet, month, learners, current, outside = {}, lock = () => false }) {
  const ids = matchLearners(sheet.learners, learners).map((l) => l?.id || null)
  const real = new Map(monthDays(month).map((x) => [x.d, x.day]))
  const cols = sheet.days.filter((x) => real.has(x.d) && !Object.hasOwn(outside, real.get(x.d)))
  const fileOff = new Set(sheet.offDays)
  const offs = []
  const marks = []
  const stat = { absent: 0, late: 0, add: 0, change: 0, clear: 0 }
  for (const x of cols) {
    const day = real.get(x.d)
    const wantOff = fileOff.has(x.d)
    const isOff = Object.hasOwn(current.off, day)
    if (wantOff !== isOff) offs.push({ day, off: wantOff })
  }
  sheet.learners.forEach((l, i) => {
    if (!ids[i]) return
    for (const x of cols) {
      const day = real.get(x.d)
      if (fileOff.has(x.d) || lock(ids[i], day)) continue
      const want = l.marks[x.d] || ''
      if (want === 'A') stat.absent++
      else if (want === 'L') stat.late++
      const cur = current.marks[ids[i]]?.[day] || ''
      if (want === cur) continue
      marks.push({ learnerId: ids[i], day, mark: want })
      if (!cur) stat.add++; else if (!want) stat.clear++; else stat.change++
    }
  })
  return {
    ids, offs, marks, stat,
    matched: ids.filter(Boolean).length,
    unmatched: sheet.learners.filter((_, i) => !ids[i]).map((l) => l.name),
    noClass: fileOff.size,
    skipped: sheet.days.length - cols.length, // columns that are not a school day of this month or are outside the school year
    changes: offs.length + marks.length,
  }
}
