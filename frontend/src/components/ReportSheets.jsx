import { headerLines } from '../lib/school.js'
import { classLabel } from '../lib/classes.js'
import { testName } from '../lib/tests.js'
import { missedText } from '../lib/results.js'
import LicenseeLine from './LicenseeLine.jsx'

// Printable pieces of the test result reports (s26): the school letterhead, the class result, and one learner's result slip.
export function Letterhead({ school }) {
  const h = headerLines(school)
  if (!h.name && !school.logo) return null
  return (
    <div className="rep-head">
      {school.logo && <img src={school.logo} alt="" className="rep-logo" />}
      <div className="rep-head-text">
        {h.name && <b>{h.name}</b>}
        {h.place && <span>{h.place}</span>}
        {h.address && <span>{h.address}</span>}
      </div>
    </div>
  )
}

const termText = (t) => `Term ${t.term}`
const infoLine = (test, cls) => [test.subject, cls && classLabel(cls), termText(test), test.schoolYear && `S.Y. ${test.schoolYear}`].filter(Boolean).join(' · ')
const pctText = (v) => (v === null || v === undefined ? '' : `${v}%`)

export function ClassReport({ school, test, cls, res, pass }) {
  const s = res.summary
  return (
    <div className="rep-class">
      <Letterhead school={school} />
      <h2 className="rep-title">CLASS TEST RESULT</h2>
      <p className="rep-sub"><b>{testName(test)}</b><br />{infoLine(test, cls)}</p>
      <table className="rep-table">
        <thead><tr><th>#</th><th>Learner</th><th>Score</th><th>%</th>{res.hasGrade && <th>Grade</th>}<th>Level</th><th>Remark</th></tr></thead>
        <tbody>
          {res.rows.map((r, i) => (
            <tr key={r.learner.id}>
              <td>{i + 1}</td><td>{r.name}</td>
              <td>{r.score === null ? '' : `${r.score}/${r.total}`}</td><td>{pctText(r.pct)}</td>{res.hasGrade && <td>{r.grade ?? ''}</td>}<td>{r.level}</td><td>{r.remark}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rep-sum">
        <span>Papers: <b>{s.n}</b> of {res.rows.length}</span>
        <span>MPS: <b>{s.mps === null ? '–' : `${s.mps}%`}</b>{s.level ? ` (${s.level})` : ''}{res.mpsGrade !== null && res.mpsGrade !== undefined ? ` · grade ${res.mpsGrade}` : ''}</span>
        <span>Passing ({pass}%): <b>{s.passRate === null ? '–' : `${s.passCount} of ${s.n} (${s.passRate}%)`}</b></span>
        <span>Highest: <b>{pctText(s.high) || '–'}</b></span>
        <span>Lowest: <b>{pctText(s.low) || '–'}</b></span>
        {(res.counts.absent + res.counts.excused) > 0 && <span>Absent / excused: <b>{res.counts.absent + res.counts.excused}</b></span>}
      </div>
      <div className="rep-sign">
        <div><i /><b>{school.teacherName || ' '}</b><span>{school.designation || 'Teacher'}</span></div>
      </div>
      <LicenseeLine />
    </div>
  )
}

export function Slip({ school, test, cls, row, summary, pass, hasGrade }) {
  const h = headerLines(school)
  return (
    <div className="rep-slip">
      <div className="rep-slip-head">
        {school.logo && <img src={school.logo} alt="" className="rep-logo sm" />}
        <div className="rep-head-text">{h.name && <b>{h.name}</b>}{h.address && <span>{h.address}</span>}</div>
      </div>
      <h3 className="rep-slip-title">TEST RESULT</h3>
      <p className="rep-slip-name">{row.name}</p>
      <p className="rep-slip-info"><b>{testName(test)}</b><br />{infoLine(test, cls)}{row.set ? ` · Set ${row.set}` : ''}</p>
      <div className="rep-slip-score">
        <div><b>{row.score}</b><span>of {row.total}</span></div>
        <div><b>{row.pct}%</b><span>{row.level}</span></div>
        {hasGrade && row.grade !== null && row.grade !== undefined && <div><b>{row.grade}</b><span>grade</span></div>}
        <div className={row.remark === 'Passed' ? 'ok' : 'low'}><b>{row.remark}</b><span>passing {pass}%</span></div>
      </div>
      {row.kind === 'score' && <p className="rep-slip-line"><b>Items to review:</b> {missedText(row)}</p>}
      {summary.mps !== null && <p className="rep-slip-line"><b>Class MPS:</b> {summary.mps}%</p>}
      <div className="rep-slip-sign"><span>{school.teacherName || 'Teacher'}</span><span>Parent / guardian signature</span></div>
    </div>
  )
}

// Result slips, six to a page (2 x 3), as printed pages.
export function SlipPages({ chunks, paper, ...rest }) {
  return chunks.map((group, i) => (
    <div key={i} className="rep-slips" style={{ width: `${paper.w}mm`, height: `${paper.h - 0.5}mm` }}>
      {group.map((row) => <Slip key={row.learner.id} row={row} {...rest} />)}
    </div>
  ))
}
