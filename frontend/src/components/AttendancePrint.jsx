import sealImg from '../images/deped_seal.png'
import logoImg from '../images/deped_logo.png'
import { sf2Extras, REASONS } from '../lib/attendanceSetup.js'
import './ecrPrint.css'

// The printed attendance record: the official DepEd School Form 2 (Daily Attendance Report of Learners).
// Seal and DepEd logo, School ID / School Year / Month / School / Grade Level / Section, the day grid (date row, weekday row,
// Total for the Month, Remarks), MALE / FEMALE / COMBINED totals per day, then Guidelines | Codes and Reasons | Summary + signatures.
// table = attendanceTable(...); meta = attendanceMeta(...); learners and status (optional) give the enrolment, DRP, T/O and T/I lines.
// Goes through PrintPreview like EcrPrint: the root's children are the header, the grid table and the footer block.
const COLS = 25 // the form always has 25 day columns; the days a month does not use stay blank

const GUIDE_FRACTIONS = [
  ['a.', 'Percentage of Enrolment', 'Registered Learner as of End of the Month', 'Enrollment as of 1st Friday of June', true],
  ['b.', 'Average Daily Attendance', 'Total Daily Attendance', 'Number of School Days in reporting month', false],
  ['c.', 'Percentage of Attendance for the month', 'Average daily attendance', 'Registered Learner as of End of the month', true],
]

const monthOnly = (m) => String(m || '').replace(/\s*\d{4}\s*$/, '') // 'December 2026' -> 'December'
const pct1 = (a, b) => `${b ? ((a / b) * 100).toFixed(1) : '0.0'}%`
const num = (v) => (typeof v === 'number' ? v : Number(v) || 0)

export default function AttendancePrint({ school, table, meta, learners = null, status = {} }) {
  const days = table.days
  const off = (i) => Boolean(table.head[0][2 + i]?.off)
  const S = table.summary
  const nDays = days.length
  const last = 2 + nDays // index of the Absent column in a body row

  // the rows by group, in the order of the form: male, female, then any learner with no sex set
  const groups = { MALE: [], FEMALE: [], OTHER: [] }
  let band = 'MALE'
  for (const r of table.body) {
    if (r.band) { band = r.band === 'MALE' ? 'MALE' : r.band === 'FEMALE' ? 'FEMALE' : 'OTHER'; continue }
    groups[band].push(r)
  }
  const locked = (r, i) => Boolean(table.lock?.(r.id, days[i].day))
  const present = (rows, i) => (off(i) ? '' : rows.filter((r) => !locked(r, i) && r.cells[2 + i] !== 'A').length) // late learners were present
  const sumCol = (rows, c) => rows.reduce((n, r) => n + num(r.cells[c]), 0)
  const everyone = [...groups.MALE, ...groups.FEMALE, ...groups.OTHER]

  const cell = (r, i, key) => {
    if (i >= nDays) return <td key={key} className="mk" />
    const v = r.cells[2 + i]
    const k = off(i) ? 'mk off' : locked(r, i) ? 'mk lock' : `mk${v === 'L' ? ' mL' : ''}`
    return <td key={key} className={k}>{v === 'A' && k === 'mk' ? 'X' : ''}</td>
  }
  const learnerRow = (r, key) => (
    <tr key={key}>
      <td className="nm">{r.cells[0]}. {r.cells[1]}</td>
      {Array.from({ length: COLS }, (_, i) => cell(r, i, i))}
      <td className="b">{r.cells[last]}</td>
      <td className="b">{r.cells[last + 1]}</td>
      <td className="tx">{r.cells[last + 2]}</td>
    </tr>
  )
  const totalRow = (label, rows, key, strong) => (
    <tr key={key} className={`sf2-tot${strong ? ' all' : ''}`}>
      <td className="nm">{label}</td>
      {Array.from({ length: COLS }, (_, i) => <td key={i} className={`mk${i < nDays && off(i) ? ' off' : ''}`}>{i < nDays ? present(rows, i) : ''}</td>)}
      <td className="b">{sumCol(rows, last)}</td>
      <td className="b">{sumCol(rows, last + 1)}</td>
      <td />
    </tr>
  )

  // the summary: the counts come from the table; enrolment and DRP / T/O / T/I from the learners' status
  const X = learners ? sf2Extras({ learners, status, month: meta.monthKey || '', year: meta.year }) : null
  const reg = S.enrolled
  const enrol = X ? X.enrol : null
  const zero = ['0', '0', '0']
  const lines = [
    ['Enrolment as of (1st Friday of June)', enrol || ['', '', '']],
    [<>Late Enrollment <b>during the month</b> (beyond cut-off)</>, zero],
    [<>Registered Learner as of <b>end of the month</b></>, reg],
    [<>Percentage of Enrolment as of <b>end of the month</b></>, enrol ? reg.map((v, i) => pct1(v, enrol[i])) : ['', '', '']],
    ['Average Daily Attendance', S.ada],
    ['Percentage of Attendance for the month', S.pct.map((v) => `${v}%`)],
    ['Number of students with 5 consecutive days of absences:', S.five],
    [<b>Dropped Out (DRP)</b>, X ? X.drop : ['', '', '']],
    [<b>Transferred Out (TO)</b>, X ? X.out : ['', '', '']],
    [<b>Transferred In (TI)</b>, X ? X.inn : ['', '', '']],
  ]

  return (
    <div className="ecr-doc sf2-doc">
      <div className="ecr-top">
        <div className="ecr-seal"><img src={sealImg} alt="" /></div>
        <div className="ecr-mid">
          <div className="sf2-title">School Form 2 (SF2) Daily Attendance Report of Learners</div>
          <div className="ecr-pursuant">(This replaced Form 1, Form 2 &amp; STS Form 4 - Absenteeism and Dropout Profile)</div>
          <div className="sf2-fields">
            <b>School ID</b><span className="ecr-box">{school.schoolId || ''}</span>
            <b>School Year</b><span className="ecr-box">{String(meta.year || '').replace('-', ' - ')}</span>
            <b>Report for the Month of</b><span className="ecr-box">{monthOnly(meta.month)}</span>
            <b>Name of School</b><span className="ecr-box name">{school.schoolName || ''}</span>
            <b>Grade Level</b>
            <span className="sf2-gs">
              <span className="ecr-box g">{String(meta.grade || meta.classText || '').replace(/^Grade\s*/i, '')}</span>
              <b>Section</b>
              <span className="ecr-box s">{meta.section || ''}</span>
            </span>
          </div>
        </div>
        <div className="ecr-dep"><img src={logoImg} alt="" /></div>
      </div>

      <table className="ecr-grid sf2-grid">
        <colgroup>
          <col style={{ width: '20%' }} />
          {Array.from({ length: COLS }, (_, i) => <col key={i} style={{ width: '2.35%' }} />)}
          <col style={{ width: '3.6%' }} /><col style={{ width: '3.6%' }} /><col style={{ width: '14%' }} />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={3} className="gray">LEARNER'S NAME<br />(Last Name, First Name, Middle Name)</th>
            <th colSpan={COLS}>(1st row for date, 2nd row for Day: M,T,W,TH,F)</th>
            <th colSpan={2} rowSpan={2} className="gray">Total for the Month</th>
            <th rowSpan={3} className="gray rem"><b>REMARK/S</b> (If <b>DROPPED OUT</b>, state reason, please refer to legend number 2.<br />If <b>TRANSFERRED IN/OUT</b>, write the name of School.)</th>
          </tr>
          <tr>{Array.from({ length: COLS }, (_, i) => <th key={i} className={`dn${i < nDays && off(i) ? ' off' : ''}`}>{i < nDays ? days[i].d : ''}</th>)}</tr>
          <tr>
            {Array.from({ length: COLS }, (_, i) => <th key={i} className={`dw${i < nDays && off(i) ? ' off' : ''}`}>{i < nDays ? days[i].wd : ''}</th>)}
            <th className="gray">Absent</th><th className="gray">Tardy</th>
          </tr>
        </thead>
        <tbody>
          {groups.MALE.map((r, i) => learnerRow(r, `m${i}`))}
          {groups.MALE.length > 0 && totalRow('MALE | TOTAL PER DAY', groups.MALE, 'mt')}
          {groups.FEMALE.map((r, i) => learnerRow(r, `f${i}`))}
          {groups.FEMALE.length > 0 && totalRow('FEMALE | TOTAL PER DAY', groups.FEMALE, 'ft')}
          {groups.OTHER.length > 0 && <tr className="ecr-band"><td colSpan={COLS + 4}>SEX NOT SET</td></tr>}
          {groups.OTHER.map((r, i) => learnerRow(r, `o${i}`))}
          {everyone.length > 0 && totalRow('COMBINED TOTAL PER DAY', everyone, 'ct', true)}
        </tbody>
      </table>

      <div className="sf2-foot" data-keep="prev">
        <div className="sf2-guide">
          <div className="sf2-h">GUIDELINES:</div>
          <ol>
            <li>The attendance shall be accomplished daily. Refer to the codes for checking learners' attendance.</li>
            <li>Dates shall be written in the preceding columns beside Learner's Name.</li>
            <li>
              To compute the following:
              <div className="sf2-formulas">
                {GUIDE_FRACTIONS.map(([k, name, top, bottom, x100]) => (
                  <div className="sf2-formula" key={k}>
                    <div className="lab">{k} <i>{name}</i></div>
                    <div className="frac"><span className="top">{top}</span><span>{bottom}</span>{x100 && <em>x 100</em>}</div>
                  </div>
                ))}
              </div>
            </li>
            <li>Every End of the month, the class adviser will submit this form to the office of the principal for recording of summary table into the School Form 4. Once signed by the principal, this form should be returned to the adviser.</li>
            <li>The adviser will extend neccessary intervention including but not limited to home visitation  to learner/s that committed 5 consecutive days of absences or those with potentials of dropping out</li>
            <li>Attendance performance of learner is expected to reflect in Form 137 and Form 138 every grading period</li>
            <li className="star">* Beginning of School Year cut-off report is every 1st Friday of School Calendar Days</li>
          </ol>
        </div>

        <div className="sf2-codes">
          <div className="sf2-h">1. CODES FOR CHECKING ATTENDANCE</div>
          <div className="codes">
            <div><b>Blank</b> - Present;</div>
            <div><b>(X)</b> - Absent;</div>
            <div><b>Tardy</b> - (half shaded: Upper = Late Comer, Lower = Cutting Classes)</div>
          </div>
          <div className="sf2-h two">2. REASONS/CAUSES OF DROP-OUTS</div>
          <div className="reasons">
            {REASONS.map(([head, items]) => (
              <div key={head}><b>{head}</b>{items.map((t) => <div className="it" key={t}>{t}</div>)}</div>
            ))}
          </div>
        </div>

        <div className="sf2-right">
          <table className="sf2-sum">
            <colgroup><col style={{ width: '62%' }} /><col style={{ width: '12.67%' }} /><col style={{ width: '12.67%' }} /><col style={{ width: '12.67%' }} /></colgroup>
            <thead>
              <tr><th className="l">Month: {monthOnly(meta.month)}</th><th colSpan={3}>Summary for the Month</th></tr>
              <tr><th className="l">No. of Days of Classes: {S.schoolDays}</th><th>M</th><th>F</th><th>TOTAL</th></tr>
            </thead>
            <tbody>
              {lines.map(([label, v], i) => (
                <tr key={i}><td className="lab">{label}</td>{v.map((x, k) => <td key={k}>{x}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <div className="sf2-signs">
            <p className="cert">I certify that this is a true and correct report</p>
            <div className="who">{school.teacherName || ' '}</div>
            <div className="line" />
            <div className="cap">(Signature of Teacher over Printed Name)</div>
            <p className="att">Attested by:</p>
            <div className="who">{school.schoolHead || ' '}</div>
            <div className="line" />
            <div className="cap">(Signature of School Head over Printed Name)</div>
          </div>
        </div>
      </div>
    </div>
  )
}
