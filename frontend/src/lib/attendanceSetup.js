// attset S1: the attendance settings (start and end of the school year, start of Term 2) and the status of a learner
// (transferred out, transferred in, dropped out). Pure helpers. Dates are 'YYYY-MM-DD'; the teacher picks a month and a day only,
// the year comes from the school year (June to December = first year, January to March = second year).
import { MONTH_NAMES, schoolYearMonths, monthDays } from './attendance.js'

const pad = (n) => String(n).padStart(2, '0')
export const KINDS = ['out', 'in', 'drop']
export const KIND_NAMES = { out: 'Transferred Out', in: 'Transferred In', drop: 'Dropped Out' }
// The DepEd list of reasons/causes of drop-outs (legend number 2 of SF2). Shown in the print legend and as the choices for a dropped-out learner.
export const REASONS = [
  ['a. Domestic-Related Factors', ['a.1. Had to take care of siblings', 'a.2. Early marriage/pregnancy', "a.3. Parents' attitude toward schooling", 'a.4. Family problems']],
  ['b. Individual-Related Factors', ['b.1. Illness', 'b.2. Overage', 'b.3. Death', 'b.4. Drug Abuse', 'b.5. Poor academic performance', 'b.6. Lack of interest/Distractions', 'b.7. Hunger/Malnutrition']],
  ['c. School-Related Factors', ['c.1. Teacher Factor', 'c.2. Physical condition of classroom', 'c.3. Peer influence']],
  ['d. Geographic/Environmental', ['d.1. Distance between home and school', 'd.2. Armed conflict (incl. Tribal wars & clanfeuds)', 'd.3. Calamities/Disasters']],
  ['e. Financial-Related', ['e.1. Child labor, work']],
  ['f. Others', []],
]

export const REASON_OPTIONS = REASONS.flatMap(([head, items]) => items.map((t) => ({ id: t, label: t, group: head })))
const KIND_SHORT = { out: 'T/O', in: 'T/I', drop: 'Dropped' }

// 'YYYY-MM-DD' from a school-year month ('2026-12') and a day number; '' when that day does not exist.
export function dateOf(month, d) {
  const [y, m] = String(month).split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return y && m && d >= 1 && d <= last ? `${y}-${pad(m)}-${pad(d)}` : ''
}
export const dayCount = (month) => { const [y, m] = String(month).split('-').map(Number); return y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 31 }
export const splitDate = (date) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || '')); return m ? { month: `${m[1]}-${m[2]}`, d: Number(m[3]) } : { month: '', d: 0 } }
export const dateWords = (date) => { const { month, d } = splitDate(date); const n = Number(month.slice(5)); return MONTH_NAMES[n - 1] ? `${MONTH_NAMES[n - 1]} ${d}` : '' }

// The settings of a school year: first day of classes, last day of classes, first day of Term 2 ('' = not set).
export function defaultSetup(label) {
  const m = schoolYearMonths(label)
  return { start: m.length ? `${m[0]}-01` : '', end: m.length ? dateOf(m.at(-1), dayCount(m.at(-1))) : '', term2: '' }
}
const okDate = (v, months) => (months.includes(splitDate(v).month) && dateOf(splitDate(v).month, splitDate(v).d) === v ? v : '')
export function cleanSetup(raw, label) {
  const months = schoolYearMonths(label)
  const def = defaultSetup(label)
  const r = raw && typeof raw === 'object' ? raw : {}
  return { start: okDate(r.start, months) || def.start, end: okDate(r.end, months) || def.end, term2: okDate(r.term2, months) }
}
// '' when the settings are fine, otherwise the message to show (English; the page translates it).
export function setupError(s) {
  if (!s.start || !s.end) return 'Choose the first and the last day of classes.'
  if (s.start >= s.end) return 'The school year must end after it begins.'
  if (s.term2 && (s.term2 <= s.start || s.term2 > s.end)) return 'Term 2 must start after the school year begins and before it ends.'
  return ''
}
// Days of a month that are outside the school year (before the first or after the last day of classes): { day: '' }, shaped like the no-class days.
export function outsideDays(month, setup) {
  const out = {}
  for (const x of monthDays(month)) if ((setup.start && x.day < setup.start) || (setup.end && x.day > setup.end)) out[x.day] = ''
  return out
}

// A learner's status: { kind: 'out' | 'in' | 'drop', date: 'YYYY-MM-DD', reason }. Anything else is dropped.
export function cleanStatusMap(raw) {
  const out = {}
  for (const [id, s] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (s && KINDS.includes(s.kind) && splitDate(s.date).d) out[id] = { kind: s.kind, date: s.date, reason: String(s.reason || '').slice(0, 200) }
  }
  return out
}
// From the date on a learner who left does not count; before the date a learner who came in does not count.
export const lockOf = (status = {}) => (id, day) => {
  const s = status[id]
  if (!s) return false
  return s.kind === 'in' ? day < s.date : day >= s.date
}
// The words for the Remarks column of the SF2: "T/O Dec 10: moved to another school".
export function statusText(s) {
  if (!s) return ''
  return `${KIND_SHORT[s.kind]} ${dateWords(s.date)}${s.reason ? `: ${s.reason}` : ''}`
}

// The 1st Friday of June of the school year's first year, as 'YYYY-MM-DD' (the SF2 enrolment cut-off). '' when the year is not 'YYYY-YYYY'.
export function enrolCutoff(year) {
  const y = Number(/^(\d{4})/.exec(String(year || ''))?.[1])
  if (!y) return ''
  for (let d = 1; d <= 7; d++) if (new Date(Date.UTC(y, 5, d)).getUTCDay() === 5) return `${y}-06-${pad(d)}`
  return ''
}

// The lines of the SF2 summary that come from the status of the learners, each [male, female, total]:
// enrol = enrolment as of the 1st Friday of June (a learner who left on or before the cut-off, or came in after it, is not counted);
// drop / out / inn = dropped out, transferred out, transferred in during the report month. Learners with no sex set count in the total only.
export function sf2Extras({ learners = [], status = {}, month, year }) {
  const cut = enrolCutoff(year)
  const by = (keep) => [learners.filter((l) => l.sex === 'M' && keep(l)).length, learners.filter((l) => l.sex === 'F' && keep(l)).length, learners.filter(keep).length]
  const counted = (l) => {
    const s = status[l.id]
    if (!s || !cut) return true
    if (s.kind === 'in') return s.date <= cut
    return s.date > cut
  }
  const inMonth = (kind) => by((l) => status[l.id]?.kind === kind && splitDate(status[l.id].date).month === month)
  return { enrol: by(counted), drop: inMonth('drop'), out: inMonth('out'), inn: inMonth('in') }
}
