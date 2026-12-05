import sealImg from '../images/deped_seal.png'
import logoImg from '../images/deped_logo.png'
import './ecrPrint.css'

// The printed attendance record (SF2), drawn like the class record: seal and DepEd logo, boxed school fields, the
// month / grade and section / teacher row, the coloured day grid, then the summary box and the signature lines.
// table = attendanceTable(...) from lib/attendance.js; meta = attendanceMeta(...). Goes through PrintPreview like EcrPrint.
const shortRegion = (r = '') => String(r).replace(/\s*\(.*\)\s*$/, '').replace(/^region\s+/i, '').trim()
const SUMMARY = [
  ['Registered learners', 'enrolled', ''], ['Absences', 'absent', ''], ['Tardies', 'late', ''],
  ['Average daily attendance', 'ada', ''], ['Percentage of attendance', 'pct', '%'], ['Absent 5 school days in a row', 'five', ''],
]

export default function AttendancePrint({ school, table, meta }) {
  const days = table.days
  const off = (i) => Boolean(table.head[0][2 + i]?.off)
  const all = table.widths.reduce((a, b) => a + b, 0)
  const sum = table.summary
  const perDay = table.absentPerDay
  return (
    <div className="ecr-doc">
      <div className="ecr-top">
        <div className="ecr-seal"><img src={sealImg} alt="" /></div>
        <div className="ecr-mid">
          <div className="ecr-title">Daily Attendance Report of Learners</div>
          <div className="ecr-pursuant">(School Form 2)</div>
          <div className="ecr-fields">
            <b>REGION</b><span className="ecr-box">{shortRegion(school.region)}</span>
            <b>DIVISION</b><span className="ecr-box">{school.division || ''}</span>
            <b>DISTRICT</b><span className="ecr-box">{school.district || ''}</span>
            <b className="r2">SCHOOL NAME</b><span className="ecr-box name">{school.schoolName || ''}</span>
            <b>SCHOOL ID</b><span className="ecr-box">{school.schoolId || ''}</span>
            <b>SCHOOL YEAR</b><span className="ecr-box">{String(meta.year || '').replace('-', ' - ')}</span>
          </div>
        </div>
        <div className="ecr-dep"><img src={logoImg} alt="" /></div>
      </div>

      <table className="ecr-info">
        <tbody><tr>
          <td>{meta.month}</td>
          <td><b>GRADE &amp; SECTION:</b> {meta.classText}</td>
          <td><b>TEACHER:</b> {meta.teacher || ''}</td>
          <td><b>SCHOOL DAYS:</b> {sum.schoolDays}</td>
        </tr></tbody>
      </table>

      <table className="ecr-grid ecr-att">
        <colgroup>{table.widths.map((w, i) => <col key={i} style={{ width: `${((w / all) * 100).toFixed(3)}%` }} />)}</colgroup>
        <thead>
          <tr>
            <th className="navy" colSpan={2} rowSpan={2}>LEARNER'S NAME<small>(Last Name, First Name, Middle Name)</small></th>
            {days.map((x, i) => <th key={x.day} className={`grp${off(i) ? ' off' : ''}`}>{x.d}</th>)}
            <th rowSpan={2}>ABSENT</th>
            <th rowSpan={2}>TARDY</th>
            <th rowSpan={2}>REMARKS</th>
          </tr>
          <tr>{days.map((x, i) => <th key={x.day} className={`num${off(i) ? ' off' : ''}`}>{x.wd}</th>)}</tr>
        </thead>
        <tbody>
          {table.body.map((r, i) => (r.band
            ? <tr key={i} className="ecr-band"><td colSpan={r.width}>{r.band}</td></tr>
            : (
              <tr key={i}>
                {r.cells.map((v, c) => {
                  const d = c - 2
                  const k = c === 0 ? 'rn' : c === 1 ? 'nm' : d < days.length ? `mk${v ? ` m${v}` : ''}${off(d) || table.lock?.(r.id, days[d].day) ? ' off' : ''}` : c === 2 + days.length + 2 ? 'tx' : 'b'
                  return <td key={c} className={k}>{v}</td>
                })}
              </tr>
            )))}
          <tr className="ecr-tot">
            <td colSpan={2} className="nm">TOTAL ABSENT PER DAY</td>
            {perDay.map((x, i) => <td key={x.day} className={`b${off(i) ? ' off' : ''}`}>{x.off ? '' : x.n[2] || ''}</td>)}
            <td /><td /><td />
          </tr>
        </tbody>
      </table>

      <div className="ecr-foot" data-keep="prev">
        <div className="ecr-sumbox">
          <div className="ecr-sumhead">SUMMARY</div>
          <table className="ecr-sum">
            <tbody>
              <tr><th /><th>MALE</th><th>FEMALE</th><th>TOTAL</th></tr>
              {SUMMARY.map(([label, k, suffix]) => (
                <tr key={k}><td className="lab">{label}</td>{sum[k].map((v, i) => <td key={i}>{v}{suffix}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ecr-signs">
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
  )
}
