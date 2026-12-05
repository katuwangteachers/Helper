import { Letterhead } from './ReportSheets.jsx'
import { classLabel } from '../lib/classes.js'
import { testName } from '../lib/tests.js'

// Printed Test Result sheet (testresult S4). Page 1: A4 portrait (frequency table + computation + signatures).
// Page 2: A4 landscape (mastery level table + competency performance analysis). Printed text stays in English.
// The two page sizes use named pages (@page tr1 / tr2); the Chromium window Katuwang opens in supports them.
export const TR_PAGE_CSS = '@page tr1 { size: 210mm 297mm; margin: 10mm; } @page tr2 { size: 297mm 210mm; margin: 12mm; }'

const infoLine = (test, cls) => [test.subject, cls && classLabel(cls), `Term ${test.term}`, test.schoolYear && `S.Y. ${test.schoolYear}`].filter(Boolean).join(' · ')
const v = (x, s = '') => (x === null || x === undefined ? '' : `${x}${s}`)

function Signers({ school, head }) {
  return (
    <div className="trp-sign">
      <div><span>Prepared by:</span><i /><b>{(school.teacherName || '').toUpperCase() || ' '}</b><span>{school.designation || 'Subject Teacher'}</span></div>
      <div><span>Noted:</span><i /><b>{(head || '').toUpperCase() || ' '}</b><span>School Head</span></div>
    </div>
  )
}

export default function TrPrint({ school, test, cls, sheet, head }) {
  const st = sheet.stats, comp = sheet.competencies
  return (
    <>
      <div className="trp-page trp-1">
        <Letterhead school={school} />
        <h2 className="rep-title">TEST RESULT</h2>
        <p className="rep-sub"><b>{testName(test)}</b><br />{infoLine(test, cls)}</p>
        <p className="trp-info"><b>Term:</b> {test.term} &nbsp; <b>Type of Test:</b> {testName(test)} &nbsp; <b>Subject:</b> {test.subject} &nbsp; <b>Grade &amp; Section:</b> {cls ? classLabel(cls) : ''}</p>
        <div className="trp-cols">
          <table className="rep-table trp-ladder">
            <thead><tr><th>Highest Possible Score</th><th>Frequency Distribution</th><th>Score (Frequency)</th><th>No. of Correct Response</th><th>% Mastery</th><th>Interpretation</th></tr></thead>
            <tbody>{sheet.ladder.map((r) => (
              <tr key={r.score}><td className="n">{r.score}</td><td className="n">{r.f || ''}</td><td className="n">{r.f ? r.d : ''}</td><td className="n">{v(r.e)}</td><td className="n">{v(r.pct, '%')}</td><td>{r.text}</td></tr>
            ))}</tbody>
            <tfoot><tr><th>TOTAL</th><th className="n">{sheet.totals.f}</th><th className="n">{sheet.totals.d}</th><th className="n">{v(sheet.totals.e)}</th><th /><th /></tr></tfoot>
          </table>
          <div className="trp-side">
            <table className="rep-table trp-kv"><tbody>
              <tr><td>Highest Possible Score</td><td className="n">{st.highestPossible}</td></tr>
              <tr><td>Highest Score Obtained</td><td className="n">{v(st.highest)}</td></tr>
              <tr><td>Lowest Score Obtained</td><td className="n">{v(st.lowest)}</td></tr>
              <tr><td>Total Cases</td><td className="n">{st.cases}</td></tr>
              <tr><td>Total No. of Correct Responses</td><td className="n">{st.totalCorrect}</td></tr>
            </tbody></table>
            <p className="trp-h">Computation</p>
            <table className="rep-table trp-kv"><tbody>
              <tr><td>Mean (Score x F / N)</td><td className="n">{v(st.mean)}</td></tr>
              <tr><td>Standard Deviation (square root of the mean)</td><td className="n">{v(st.sqrtMean)}</td></tr>
              <tr><td>Mean Percentage Score</td><td className="n">{v(st.mps, '%')}</td></tr>
              <tr><td>Learners above the mean</td><td className="n">{v(st.aboveMean, '%')}</td></tr>
              <tr><td>Tabulated Mean (MPS / 2 + 50)</td><td className="n">{v(st.tabulatedMean)}</td></tr>
              {sheet.bands.map((b) => <tr key={b.id}><td>{b.label} (score {b.from} - {b.to})</td><td className="n">{v(b.pct, '%')}</td></tr>)}
            </tbody></table>
            <p className="trp-h">Legend</p>
            <table className="rep-table trp-kv"><tbody>
              <tr><td>0% - 49%</td><td>Not Mastered</td></tr>
              <tr><td>50% - 74%</td><td>Nearly Mastered</td></tr>
              <tr><td>75% - 100%</td><td>Mastered</td></tr>
            </tbody></table>
            <Signers school={school} head={head} />
          </div>
        </div>
      </div>

      <div className="trp-page trp-2">
        <p className="trp-mini"><b>{(school.schoolName || '').toUpperCase()}</b> · {testName(test)} · {infoLine(test, cls)}</p>
        <h3 className="rep-h">MASTERY LEVEL FOR TEST RESULTS</h3>
        <table className="rep-table trp-levels">
          <thead><tr><th>Description</th><th>Range of Learner's Score</th><th>No.</th><th>%</th></tr></thead>
          <tbody>{sheet.levels.rows.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.range}</td><td className="n">{r.count}</td><td className="n">{r.pct}%</td></tr>)}</tbody>
          <tfoot><tr><th>TOTAL</th><th>-</th><th className="n">{sheet.levels.count}</th><th className="n">{sheet.levels.pct}%</th></tr></tfoot>
        </table>
        <h3 className="rep-h">COMPETENCY PERFORMANCE ANALYSIS</h3>
        {comp.rows.length > 0 && (
          <table className="rep-table trp-comp">
            <thead><tr><th>Item Placement</th><th>Total Test Items</th><th>Total Score</th><th>Mean</th><th>Mean Percentage Score</th><th>Variance</th><th>Standard Deviation</th><th>Learning Competencies</th></tr></thead>
            <tbody>{comp.rows.map((r) => (
              <tr key={r.key}><td>{r.placement}</td><td className="n">{r.totalItems}</td><td className="n">{r.totalScore}</td><td className="n">{r.mean}</td><td className="n">{r.meanPct}%</td><td className="n">{r.variance}</td><td className="n">{r.sd}</td><td>{r.code ? `${r.code} ` : ''}{r.name}</td></tr>
            ))}</tbody>
          </table>
        )}
        <p className="rep-note">{comp.conclusion}</p>
      </div>
    </>
  )
}
