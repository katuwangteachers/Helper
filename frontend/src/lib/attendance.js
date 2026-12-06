// ecrprev S2: the attendance record (DepEd SF2, Daily Attendance Report of Learners). Pure helpers: no storage, no screen.
// A mark is kept only for a day a learner was Absent ('A') or Late ('L'); a school day with no mark means present.
// A "no class" day (holiday, typhoon) counts for nobody. Days are 'YYYY-MM-DD'; school days are Monday to Friday.
import { bandRows } from './ecrSheet.js'
import { sortLearners } from './classes.js'

export const MARKS = ['A', 'L']
// One tap on a day cell: present -> absent -> late -> present.
export const nextMark = (cur) => (cur === 'A' ? 'L' : cur === 'L' ? '' : 'A')

export const WEEKDAYS = ['M', 'T', 'W', 'TH', 'F'] // headings of the five columns of a week, as on the SF2
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n) => String(n).padStart(2, '0')

// '2026-2027' -> the months of the school year, June to March: ['2026-06', ... '2027-03']. Anything else -> [].
export function schoolYearMonths(label) {
  const m = /^(\d{4})\s*[-–]\s*(\d{4})$/.exec(String(label || '').trim())
  if (!m || Number(m[2]) !== Number(m[1]) + 1) return []
  return [...[6, 7, 8, 9, 10, 11, 12].map((k) => `${m[1]}-${pad(k)}`), ...[1, 2, 3].map((k) => `${m[2]}-${pad(k)}`)]
}

export const monthLabel = (month) => { const [y, m] = String(month).split('-').map(Number); return MONTH_NAMES[m - 1] ? `${MONTH_NAMES[m - 1]} ${y}` : '' }

// The month to open first: this month when it belongs to the school year, otherwise the first month of the year.
export function defaultMonth(label, today = new Date()) {
  const list = schoolYearMonths(label)
  const now = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`
  return list.includes(now) ? now : list[0] || now
}

// Every Monday-to-Friday of a month, in order: [{ day: '2026-12-03', d: 3, wd: 'TH', week: 0 }]. `week` counts the Monday-to-Friday rows of the SF2 (0, 1, ...).
export function monthDays(month) {
  const [y, m] = String(month).split('-').map(Number)
  if (!y || !MONTH_NAMES[m - 1]) return []
  const out = []
  let week = -1
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  for (let d = 1; d <= last; d++) {
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 Sunday
    if (wd === 0 || wd === 6) continue
    if (wd === 1 || week < 0) week += 1
    out.push({ day: `${y}-${pad(m)}-${pad(d)}`, d, wd: WEEKDAYS[wd - 1], week })
  }
  return out
}

// The days that count: Monday to Friday of the month without the no-class days. `off` = { day: note }.
export const schoolDays = (month, off = {}) => monthDays(month).filter((x) => !Object.hasOwn(off, x.day))

// The longest run of Absent marks on consecutive school days (a no-class day does not break a run).
export function longestAbsentRun(days, marks = {}) {
  let best = 0
  let run = 0
  for (const x of days) { run = marks[x.day] === 'A' ? run + 1 : 0; if (run > best) best = run }
  return best
}

const sum = (list) => list.reduce((n, v) => n + v, 0)
const two = (v) => Math.round(v * 100) / 100

// The summary under the SF2, by sex: [male, female, total] for each line. Learners with no sex set count in the total only.
// Average daily attendance = (school days x learners - absent marks) / school days; late learners were present, so they count.
// lock(learnerId, day) = true when that learner does not count on that day (came in later, or left): see lib/attendanceSetup.js.
export function attendanceSummary({ learners, marks = {}, off = {}, month, lock = () => false }) {
  const days = schoolDays(month, off)
  const mine = (l) => days.filter((x) => !lock(l.id, x.day))
  const by = (pick) => { const a = learners.filter((l) => l.sex === 'M'); const b = learners.filter((l) => l.sex === 'F'); return [pick(a), pick(b), pick(learners)] }
  const absentOf = (l) => mine(l).filter((x) => marks[l.id]?.[x.day] === 'A').length
  const lateOf = (l) => mine(l).filter((x) => marks[l.id]?.[x.day] === 'L').length
  const last = days.at(-1)
  const enrolled = by((list) => list.filter((l) => !last || !lock(l.id, last.day)).length) // registered at the end of the month
  const present = by((list) => sum(list.map((l) => mine(l).length))) // learner-days that count
  const absent = by((list) => sum(list.map(absentOf)))
  const late = by((list) => sum(list.map(lateOf)))
  const raw = present.map((n, i) => (days.length && n ? (n - absent[i]) / days.length : 0)) // the percentage uses the exact average, not the rounded one
  const ada = raw.map(two)
  const pct = raw.map((v, i) => (enrolled[i] ? two((v / enrolled[i]) * 100) : 0))
  const five = by((list) => list.filter((l) => longestAbsentRun(mine(l), marks[l.id]) >= 5).length)
  return { schoolDays: days.length, enrolled, absent, late, ada, pct, five }
}

// Per day: how many learners were absent, [male, female, total] -> the row "TOTAL Absent per day" of the SF2.
export function dailyAbsent({ learners, marks = {}, month, off = {}, lock = () => false }) {
  return monthDays(month).map((x) => {
    if (Object.hasOwn(off, x.day)) return { ...x, off: true, n: [0, 0, 0] }
    const gone = (list) => list.filter((l) => !lock(l.id, x.day) && marks[l.id]?.[x.day] === 'A').length
    return { ...x, off: false, n: [gone(learners.filter((l) => l.sex === 'M')), gone(learners.filter((l) => l.sex === 'F')), gone(learners)] }
  })
}

// The same table shape as the class record (head, body with MALE / FEMALE bands, widths), so the print preview can use it.
// Cells hold the mark ('A', 'L') or '' for a day present or a no-class day. Last columns: Absent, Tardy (counts), Remarks (empty, to write on).
export function attendanceTable({ learners, marks = {}, off = {}, month, name, lock = () => false, remarks = () => '' }) {
  const all = monthDays(month)
  const days = schoolDays(month, off)
  const top = [{ t: 'No.', rs: 2 }, { t: "LEARNER'S NAME", rs: 2 }, ...all.map((x) => ({ t: String(x.d), day: x.day, off: Object.hasOwn(off, x.day) })), { t: 'Absent', rs: 2 }, { t: 'Tardy', rs: 2 }, { t: 'Remarks', rs: 2 }]
  const low = all.map((x) => ({ t: x.wd, day: x.day, off: Object.hasOwn(off, x.day) }))
  const widths = [5, 30, ...all.map(() => 3), 7, 7, 18]
  const rows = sortLearners(learners, true).map((l) => ({ learner: l }))
  const body = bandRows(rows, (r, no) => {
    const m = marks[r.learner.id] || {}
    const own = days.filter((x) => !lock(r.learner.id, x.day))
    const cells = [no, name(r.learner), ...all.map((x) => (Object.hasOwn(off, x.day) || lock(r.learner.id, x.day) ? '' : m[x.day] || ''))]
    cells.push(own.filter((x) => m[x.day] === 'A').length || '', own.filter((x) => m[x.day] === 'L').length || '', remarks(r.learner))
    return cells
  }, widths.length)
  return { head: [top, low], body, widths, days: all, summary: attendanceSummary({ learners, marks, off, month, lock }), absentPerDay: dailyAbsent({ learners, marks, off, month, lock }), lock }
}

// The words printed in the header of the SF2 (like printMeta for the class record).
export const attendanceMeta = ({ classText, month, teacher, year, grade = '', section = '' }) => ({ classText, month: monthLabel(month), monthKey: month, teacher: teacher || '', year, grade, section })
