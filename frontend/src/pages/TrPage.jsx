import { Fragment, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import PageHeader from '../components/PageHeader.jsx'
import TrPrint, { TR_PAGE_CSS } from '../components/TrPrint.jsx'
import { getMeta, setMeta } from '../db/db.js'
import { useT } from '../components/LangContext.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listScores } from '../lib/scoreStore.js'
import { testName } from '../lib/tests.js'
import { classLabel } from '../lib/classes.js'
import { getCurrentTest, setCurrentTest, pickCurrent } from '../lib/currentTest.js'
import { testStem, testLabel, fileOf } from '../lib/fileNames.js'
import { trSheet } from '../lib/trSheet.js'
import { trWorkbook } from '../lib/trXlsx.js'
import { Letterhead } from '../components/ReportSheets.jsx'
import '../pages/resultsPage.css'
import './trPage.css'

const TEXT_KEY = { 'MASTERED': 'Mastered', 'NEARLY MASTERED': 'Nearly mastered', 'NOT MASTERED': 'Not mastered' }
const CHIP = { 'MASTERED': 'good', 'NEARLY MASTERED': 'warn', 'NOT MASTERED': 'bad' }
const show = (v, suffix = '') => (v === null || v === undefined ? '' : `${v}${suffix}`)

// Test result sheet (testresult S3): the DepEd TR sheet for one test, worked out from the saved scores (lib/trSheet.js).
// S4 adds printing (A4 portrait + A4 landscape); the Excel file is S5.
export default function TrPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [testId, setTestId] = useState('')
  const [records, setRecords] = useState([])
  const [head, setHead] = useState('') // school head, printed under "Noted"
  const [job, setJob] = useState(false)

  useEffect(() => {
    (async () => {
      const [ts, cl, lr] = await Promise.all([listTests(year), listClasses(year), listAllLearners()])
      setTests(ts); setClasses(cl); setLearners(lr)
      const counts = await Promise.all(ts.map(async (t) => (await listScores(t.id)).length))
      const first = ts.find((_, i) => counts[i] > 0) || ts[0]
      const last = await getCurrentTest()
      setTestId((id) => (ts.some((t) => t.id === id) ? id : pickCurrent(ts, last, first?.id || '')))
    })().catch(() => {})
  }, [year])
  useEffect(() => { getMeta('trHead').then((v) => { if (v) setHead(String(v)) }).catch(() => {}) }, [])
  useEffect(() => { if (testId) listScores(testId).then(setRecords).catch(() => setRecords([])); else setRecords([]) }, [testId])

  const test = tests.find((t) => t.id === testId) || null
  useEffect(() => { if (testId) setCurrentTest(testId) }, [testId]) // every step remembers the same test
  const cls = test ? classes.find((c) => c.id === test.classId) || null : null
  const sheet = useMemo(() => (test ? trSheet({ test, learners: learners.filter((l) => l.classId === test.classId), records }) : null), [test, learners, records])
  const st = sheet?.stats
  const exportXlsx = () => {
    const bytes = trWorkbook({ sheet, school, test, cls, head })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    a.download = fileOf(testStem(test, cls, year), 'Test result sheet', 'xlsx')
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const saveHead = () => { const v = head.trim(); setHead(v); setMeta('trHead', v).catch(() => {}) }
  // Open the print dialog for the printed pages, then remove them (same as Test results).
  useEffect(() => {
    if (!job) return undefined
    const done = () => setJob(false)
    window.addEventListener('afterprint', done)
    const id = setTimeout(() => { try { window.print() } catch { /* ignore */ } setJob(false) }, 150)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [job])
  const comp = sheet?.competencies

  return (
    <section className="page wide">
      <PageHeader id="report-tr" onGo={onGo} />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {!tests.length ? (
        <div className="card empty"><p>{tr('No tests yet. Build a test, print and check the papers first.')}</p><button type="button" className="btn" onClick={() => onGo('test')}>{tr('Go to Test')}</button></div>
      ) : (
        <>
          <div className="card">
            <div className="rs-bar">
              <label className="field"><span className="field-label">{tr('Test')}</span>
                <select value={testId} onChange={(e) => setTestId(e.target.value)}>{tests.map((t) => <option key={t.id} value={t.id}>{testLabel(classes, t, year)}</option>)}</select>
              </label>
              <label className="field"><span className="field-label">{tr('Noted by (school head)')}</span>
                <input type="text" value={head} onChange={(e) => setHead(e.target.value)} onBlur={saveHead} placeholder={tr('Name')} />
              </label>
              <button type="button" className="btn" disabled={!sheet || sheet.cases === 0} onClick={() => setJob(true)}>{tr('Print test result sheet')}</button>
              <button type="button" className="btn secondary" disabled={!sheet || sheet.cases === 0 || !sheet.exportable} onClick={exportXlsx}>{tr('Download (Excel)')}</button>
            </div>
            {sheet && (
              <div className="chips">
                {cls && <span className="chip">{tr(classLabel(cls))}</span>}
                <span className="chip">{tr('Highest possible score')} <b>{sheet.hp}</b></span>
                <span className="chip">{fmt('{a} of {b} learners with a score', { a: sheet.cases, b: sheet.cases + sheet.absent + sheet.noScore })}</span>
                {st.mps !== null && <span className="chip">MPS <b>{st.mps}%</b></span>}
                {sheet.absent + sheet.noScore > 0 && <span className="chip warn">{fmt('{n} not counted (absent, excused or no score)', { n: sheet.absent + sheet.noScore })}</span>}
                {sheet.balanced === true && <span className="chip good">{tr('Totals match')}</span>}
                {sheet.balanced === false && <span className="chip bad">{tr('Totals do not match')}</span>}
              </div>
            )}
            {sheet && sheet.cases === 0 && <p className="muted">{tr('No scores for this test yet. Check the papers (Test Checker > Check) or type scores on the Class record.')}</p>}
            {sheet && sheet.cases > 0 && !sheet.exportable && <p className="muted tr-note">{tr('The Excel file needs a whole-number highest possible score of 60 or less. Printing still works.')}</p>}
            {sheet && sheet.notes.map((n) => <p key={n} className="muted tr-note">{tr(n)}</p>)}
          </div>

          {sheet && sheet.cases > 0 && (
            <>
              <div className="tr-doc">
                <div className="tr-sheet">
                  <div className="tr-left">
                    <table className="tr-t">
                      <thead><tr><th>{tr('Score')}</th><th>{tr('Freq.')}</th><th>{tr('Score x Freq.')}</th><th>{tr('Correct')}</th><th>{tr('% Mastery')}</th><th>{tr('Interpretation')}</th></tr></thead>
                      <tbody>
                        {sheet.ladder.map((r) => (
                          <tr key={r.score} className={r.f === 0 && r.e === null ? 'tr-dim' : ''}>
                            <td className="tr-num">{r.score}</td><td className="tr-num">{r.f || ''}</td><td className="tr-num">{r.f ? r.d : ''}</td>
                            <td className="tr-num">{show(r.e)}</td><td className="tr-num">{show(r.pct, '%')}</td>
                            <td className={`tr-int ${CHIP[r.text] || ''}`}>{r.text ? tr(TEXT_KEY[r.text]) : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot><tr><th>{tr('Total')}</th><th className="tr-num">{sheet.totals.f}</th><th className="tr-num">{sheet.totals.d}</th><th className="tr-num">{show(sheet.totals.e)}</th><th /><th /></tr></tfoot>
                    </table>
                    {!sheet.eReady && <p className="muted">{tr('"No. of correct response" needs checked papers with answers, so it is empty here.')}</p>}
                  </div>
                  <div className="tr-right">
                    <Letterhead school={school} />
                    <dl className="tr-info">
                      <dt>{tr('Term')}:</dt><dd>{test.term}</dd>
                      <dt>{tr('Type of test')}:</dt><dd>{testName(test)}</dd>
                      <dt>{tr('Subject')}:</dt><dd>{test.subject}</dd>
                      <dt>{tr('Grade and section')}:</dt><dd>{cls ? classLabel(cls) : ''}</dd>
                    </dl>
                    <dl className="tr-facts">
                      <dt>{tr('Highest possible score')}:</dt><dd>{st.highestPossible}</dd>
                      <dt>{tr('Highest score obtained')}:</dt><dd>{st.highest}</dd>
                      <dt>{tr('Lowest score obtained')}:</dt><dd>{st.lowest}</dd>
                      <dt>{tr('Total cases')}:</dt><dd>{st.cases}</dd>
                      <dt>{tr('Total no. of correct responses')}:</dt><dd>{st.totalCorrect}</dd>
                    </dl>
                    <p className="tr-comp-h">{tr('Computation')}</p>
                    <div className="tr-boxes">
                      <div><small>Score(F)/N</small><b>{tr('Mean')}</b><span>{show(st.mean)}</span></div>
                      <div><small>{tr('Square root of mean')}</small><b>{tr('Standard deviation')}</b><span>{show(st.sqrtMean)}</span></div>
                      <div><small>Mean/{tr('No. of items')} x100</small><b>{tr('Mean percentage score')}</b><span>{show(st.mps, '%')}</span></div>
                      <div><small>F(above the mean)/N x100</small><b>{tr('Score on or above the mean')}</b><span>{show(st.aboveMean, '%')}</span></div>
                    </div>
                    <dl className="tr-dl tr-bands">
                      {sheet.bands.map((b) => (<Fragment key={b.id}><dt>{b.label} <span className="muted">({b.from}-{b.to})</span></dt><dd>{show(b.pct, '%')} <span className="muted">({b.count})</span></dd></Fragment>))}
                    </dl>

              <div className="tr-levels">
                  <h3 className="tr-sh">{tr('Mastery level for test results')}</h3>
                  <div>
                    <table className="tr-t">
                      <thead><tr><th>{tr('Description')}</th><th>{tr("Range of learner's score")}</th><th>{tr('No.')}</th><th>%</th></tr></thead>
                      <tbody>{sheet.levels.rows.map((r) => <tr key={r.label}><td>{tr(r.label)}</td><td>{r.range}</td><td className="tr-num">{r.count}</td><td className="tr-num">{r.pct}%</td></tr>)}</tbody>
                      <tfoot><tr><th>{tr('Total')}</th><th>-</th><th className="tr-num">{sheet.levels.count}</th><th className="tr-num">{sheet.levels.pct}%</th></tr></tfoot>
                    </table>
                  </div>
              </div>
                  </div>
                </div>

              <div className="tr-sec">
                <h3 className="tr-sh">{tr('Competency performance analysis')}</h3>
                {comp.rows.length > 0 ? (
                  <div>
                    <table className="tr-t">
                      <thead><tr><th>{tr('Item placement')}</th><th>{tr('Total test items')}</th><th>{tr('Total score')}</th><th>{tr('Mean')}</th><th>{tr('Mean percentage score')}</th><th>{tr('Variance')}</th><th>{tr('Standard deviation')}</th><th>{tr('Learning competencies')}</th></tr></thead>
                      <tbody>{comp.rows.map((r) => (
                        <tr key={r.key}><td>{r.placement}</td><td className="tr-num">{r.totalItems}</td><td className="tr-num">{r.totalScore}</td><td className="tr-num">{r.mean}</td>
                          <td className="tr-num"><span className={`tr-int ${r.tone === 'good' ? 'good' : r.tone === 'mid' ? 'warn' : 'bad'}`}>{r.meanPct}%</span></td>
                          <td className="tr-num">{r.variance}</td><td className="tr-num">{r.sd}</td><td>{r.code ? `${r.code} ` : ''}{r.name}</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">{tr('Set the competencies and their item numbers on the Test page, and check the papers, to see this table.')}</p>
                )}
                <p className="tr-conclusion">{comp.conclusion}</p>
              </div>
              </div>
              <p className="muted">{tr('Prints on two pages: page 1 A4 portrait, page 2 A4 landscape. In the print window choose "Save as PDF" to keep a file. The printed sheet stays in English. The Excel file has the same numbers on two sheets.')}</p>
            </>
          )}
        </>
      )}
      {job && sheet && createPortal(
        <div className="rep-print">
          <style>{TR_PAGE_CSS}</style>
          <TrPrint school={school} test={test} cls={cls} sheet={sheet} head={head} />
        </div>,
        document.body,
      )}
    </section>
  )
}
