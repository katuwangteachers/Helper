// attendance S9: the attendance record as the DepEd SF2 Excel template (src/templates/SF2.xlsx), filled in with the saved data.
// The file is the template itself (seal, DepEd logo, merges, print setup kept); only the cells below change.
// Template layout: names in C (numbers in B) rows 13-62 (male) and 64-113 (female), one column per school day in E:AC
// (row 11 = date, row 12 = M T W TH F), Absent / Tardy in AD / AE, Remarks in AF, "total per day" rows 63, 114, 115.
// Marks: ✗ absent, / tardy (half a day, as the template counts it), — no class.
import { colName } from './ecrXlsx.js'
import { openZip } from './zip.js'
import { patchSheet, repack } from './ecrTemplate.js'
import { MONTH_NAMES } from './attendance.js'
import { splitDate } from './attendanceSetup.js'

export const SF2_MARKS = { A: '✗', L: '/', OFF: '—' }
const MALE = 13, FEMALE = 64, CAP = 50, DAY0 = 4, DAYS = 25 // first day column is E (index 4); E:AC = 25 columns

// table = attendanceTable(...); learners = the class learners ({ id, sex }); status = { learnerId: { kind, date } };
// meta = { month 'YYYY-MM', year, schoolId, schoolName, grade, section, teacher, schoolHead }.
// Returns the .xlsx bytes, or null when the learners do not fit (more than 50 of one sex, or a learner with no sex set): the plain writer is used then.
export async function fillSf2(bytes, { table, learners = [], status = {}, meta }) {
  const lists = { M: [], F: [] }
  let band = ''
  for (const r of table.body) {
    if (r.band) { band = r.band; continue }
    if (band === 'MALE') lists.M.push(r); else if (band === 'FEMALE') lists.F.push(r); else return null
  }
  if (lists.M.length > CAP || lists.F.length > CAP || table.days.length > DAYS) return null

  const e = new Map()
  const days = table.days
  const off = days.map((x, i) => Boolean(table.head[0][2 + i]?.off))
  const [y, m] = meta.month.split('-').map(Number)
  const monthWords = `${MONTH_NAMES[m - 1].toUpperCase()} ${y}`

  // heading
  e.set('D6', meta.schoolId || ''); e.set('L6', String(meta.year || '').replace('-', ' - ')); e.set('Y6', monthWords)
  e.set('D8', meta.schoolName || ''); e.set('Y8', meta.grade || ''); e.set('AD8', meta.section || '')
  e.set('AC117', { v: `Month: ${MONTH_NAMES[m - 1]} ${y}` })
  e.set('AF117', { f: `"No. of Days of Classes: ${table.summary.schoolDays}"`, v: `No. of Days of Classes: ${table.summary.schoolDays}` })
  e.set('AE141', (meta.teacher || '').toUpperCase()); e.set('AE145', (meta.schoolHead || '').toUpperCase())

  // the date and weekday of each school day; the unused columns are cleared (the template holds a sample month)
  for (let i = 0; i < DAYS; i++) {
    const c = colName(DAY0 + i)
    e.set(`${c}11`, days[i] ? days[i].d : null); e.set(`${c}12`, days[i] ? days[i].wd : null)
  }

  // learners: one block per sex
  const blocks = [['M', MALE, lists.M], ['F', FEMALE, lists.F]]
  const totals = { M: { a: [], t: 0, tardy: 0, absent: 0 }, F: { a: [], t: 0, tardy: 0, absent: 0 } }
  for (const [sex, first, list] of blocks) {
    const per = days.map(() => 0)
    let absent = 0, tardy = 0
    list.forEach((r, k) => {
      const row = first + k
      const cells = days.map((x, i) => (off[i] ? SF2_MARKS.OFF : SF2_MARKS[r.cells[2 + i]] || ''))
      const a = days.filter((x, i) => r.cells[2 + i] === 'A').length
      const t = days.filter((x, i) => r.cells[2 + i] === 'L').length
      days.forEach((x, i) => { if (r.cells[2 + i] === 'A') per[i]++ })
      absent += a; tardy += t * 0.5
      e.set(`B${row}`, k + 1); e.set(`C${row}`, r.cells[1])
      for (let i = 0; i < DAYS; i++) e.set(`${colName(DAY0 + i)}${row}`, days[i] ? cells[i] || null : null)
      // rows 32-62 and 78-113 already hold the template's shared formulas (only the shown value is given); the others get the same formula
      const own = (row >= 32 && row <= 62) || row >= 78
      e.set(`AD${row}`, own ? { v: a } : { f: `IF(C${row}="","",COUNTIF(E${row}:AC${row},"✗"))`, v: a })
      e.set(`AE${row}`, own ? { v: t * 0.5 } : { f: `IFERROR(IF(C${row}="","",COUNTIF(E${row}:AC${row},"/"))*0.5,"")`, v: t * 0.5 })
      e.set(`AF${row}`, r.cells[2 + days.length + 2] || null)
    })
    // empty seats: the formulas of the first rows still need a shown value
    for (let k = list.length; k < CAP; k++) {
      const row = first + k
      if (!((row >= 32 && row <= 62) || row >= 78)) { e.set(`AD${row}`, { f: `IF(C${row}="","",COUNTIF(E${row}:AC${row},"✗"))`, v: '' }); e.set(`AE${row}`, { f: `IFERROR(IF(C${row}="","",COUNTIF(E${row}:AC${row},"/"))*0.5,"")`, v: '' }) }
    }
    const last = first + CAP - 1, tot = first + CAP // the "total per day" row follows the 50 seats
    for (let i = 0; i < DAYS; i++) {
      const c = colName(DAY0 + i)
      e.set(`${c}${tot}`, days[i] ? { f: `COUNTIF(${c}${first}:${c}${last},"✗")`, v: per[i] } : null)
    }
    e.set(`AD${tot}`, { f: `SUM(AD${first}:AD${last})`, v: absent }); e.set(`AE${tot}`, { f: `SUM(AE${first}:AE${last})`, v: tardy })
    totals[sex] = { a: per, absent, tardy }
  }
  // combined total per day (row 115)
  for (let i = 0; i < DAYS; i++) {
    const c = colName(DAY0 + i)
    e.set(`${c}115`, days[i] ? { f: `${c}63+${c}114`, v: totals.M.a[i] + totals.F.a[i] } : null)
  }
  e.set('AD115', { f: 'AD63+AD114', v: totals.M.absent + totals.F.absent }); e.set('AE115', { f: 'AE63+AE114', v: totals.M.tardy + totals.F.tardy })

  // summary for the month (M, F, TOTAL). The template's enrolment-as-of-1st-Friday and late-enrolment lines are left for the teacher.
  const S = table.summary
  const put = (row, list) => ['AI', 'AJ', 'AK'].forEach((c, i) => e.set(`${c}${row}`, list[i]))
  put(123, S.enrolled); put(127, S.ada); put(128, S.pct.map((v) => v / 100)) // that row is formatted as a percentage; put(130, S.five)
  const inMonth = (kind) => {
    const hit = (sex) => learners.filter((l) => (sex ? l.sex === sex : true) && status[l.id]?.kind === kind && splitDate(status[l.id].date).month === meta.month).length
    return [hit('M'), hit('F'), hit('')]
  }
  put(132, inMonth('drop')); put(134, inMonth('out')); put(136, inMonth('in'))

  const zip = openZip(bytes)
  const xml = patchSheet(await zip.text('xl/worksheets/sheet1.xml'), e)
  return repack(bytes, xml, { sheetName: '', oldName: '' })
}
