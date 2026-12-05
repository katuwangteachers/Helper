import { useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { useT } from '../components/LangContext.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses } from '../lib/classStore.js'
import { listScores } from '../lib/scoreStore.js'
import { testName } from '../lib/tests.js'
import { classLabel } from '../lib/classes.js'
import { getCurrentTest, setCurrentTest, pickCurrent } from '../lib/currentTest.js'
import { testStem, testLabel, fileOf } from '../lib/fileNames.js'
import { analyseItems, countsText, itemsCsv, MIN_PAPERS } from '../lib/itemAnalysis.js'
import ReportButtons from '../components/ReportPrint.jsx'
import { itemAnalysisDoc } from '../lib/reportDoc.js'
import { reliability } from '../lib/reliability.js'
import './itemAnalysis.css'

// Item analysis (s22): difficulty, discrimination, distractors and a Keep / Revise / Discard verdict for every item,
// worked out from the papers saved on the Check page. Typed scores and papers saved with no key are left out.
export default function ItemAnalysisPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many, o = {}) => fmt(n === 1 ? one : many, { n, ...o })
  const counts = (it) => countsText(it).replace(/blank (\d+)/, (_, n) => `${tr('blank')} ${n}`).replace(/two (\d+)/, (_, n) => `${tr('two')} ${n}`)
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [testId, setTestId] = useState('')
  const [records, setRecords] = useState([])

  useEffect(() => {
    (async () => {
      const [ts, cl] = await Promise.all([listTests(year), listClasses(year)])
      setTests(ts); setClasses(cl)
      const counts = await Promise.all(ts.map(async (t) => (await listScores(t.id)).length))
      const first = ts.find((_, i) => counts[i] > 0) || ts[0]
      const last = await getCurrentTest()
      setTestId((id) => (ts.some((t) => t.id === id) ? id : pickCurrent(ts, last, first?.id || '')))
    })().catch(() => {})
  }, [year])
  useEffect(() => { if (testId) listScores(testId).then(setRecords).catch(() => setRecords([])); else setRecords([]) }, [testId])

  const test = tests.find((t) => t.id === testId) || null
  useEffect(() => { if (testId) setCurrentTest(testId) }, [testId]) // every step remembers the same test
  const res = useMemo(() => (test ? analyseItems(test, records) : null), [test, records])
  const cls = test ? classes.find((c) => c.id === test.classId) : null
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([itemsCsv(res, testName(test))], { type: 'text/csv;charset=utf-8' }))
    a.download = fileOf(testStem(test, cls, year), 'Item analysis', 'csv')
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const rel = useMemo(() => (test ? reliability(test, records) : null), [test, records])
  const doc = useMemo(() => (res && res.papers ? itemAnalysisDoc({ res, test, cls, rel }) : null), [res, test, cls, rel])
  const skipped = res ? res.skipped.noKey + res.skipped.set : 0

  return (
    <section className="page wide">
      <PageHeader id="report-items" onGo={onGo} />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {!tests.length ? (
        <div className="card empty"><p>{tr('No tests yet. Build a test, print and check the papers first.')}</p><button type="button" className="btn" onClick={() => onGo('test')}>{tr('Go to Test')}</button></div>
      ) : (
        <div className="card">
          <div className="ia-bar">
            <label className="field"><span className="field-label">{tr('Test')}</span>
              <select value={testId} onChange={(e) => setTestId(e.target.value)}>{tests.map((t) => <option key={t.id} value={t.id}>{testLabel(classes, t, year)}</option>)}</select>
            </label>
            <button type="button" className="btn secondary" disabled={!res || !res.papers} onClick={download}>{tr('Download (CSV)')}</button>
            <ReportButtons school={school} doc={doc} fileName={`${test ? testStem(test, cls, year) : 'Test'} - Item analysis`} />
          </div>
          {res && (
            <>
              <div className="chips">
                {cls && <span className="chip">{tr(classLabel(cls))}</span>}
                <span className="chip">{pl(res.papers, '{n} paper used', '{n} papers used')}</span>
                {res.enough && <span className="chip">{fmt('upper and lower groups of {n}', { n: res.k })}</span>}
                {res.enough && <span className="chip good">{res.summary.keep} {tr('keep')}</span>}
                {res.enough && <span className="chip warn">{res.summary.revise} {tr('revise')}</span>}
                {res.enough && <span className="chip bad">{res.summary.discard} {tr('discard')}</span>}
                {rel && rel.value !== null && <span className={`chip ${rel.value >= 0.7 ? 'good' : rel.value >= 0.5 ? 'warn' : 'bad'}`}>KR-20 <b>{rel.value.toFixed(2)}</b> {tr(rel.label)}</span>}
                {rel && rel.mean !== null && <span className="chip">{tr('mean')} <b>{rel.mean}</b> {tr('of')} {rel.items} · SD <b>{rel.sd}</b></span>}
              </div>
              {rel && rel.value === null && res.papers > 0 && <p className="muted">{tr(rel.reason)}</p>}
              {skipped > 0 && <p className="muted">{res.skipped.noKey ? pl(res.skipped.noKey, '{n} saved paper has no score yet (no answer key when checked) and was left out.', '{n} saved papers have no score yet (no answer key when checked) and were left out.') + ' ' : ''}{res.skipped.set ? pl(res.skipped.set, '{n} paper of a set that needs a new shuffle was left out.', '{n} papers of a set that needs a new shuffle were left out.') : ''}</p>}
              {res.papers === 0 ? (
                <p className="muted">{tr('No checked papers are saved for this test yet. Check the papers (Test Checker > Check) and press Save. Typed scores are not used here because they have no answers.')}</p>
              ) : (
                <>
                  {!res.enough && <p className="print-warn">{pl(res.papers, 'Only {n} paper so far. Difficulty is shown, but discrimination and verdicts need at least {m} checked papers.', 'Only {n} papers so far. Difficulty is shown, but discrimination and verdicts need at least {m} checked papers.', { m: MIN_PAPERS })}</p>}
                  {res.enough && res.papers < 30 && <p className="muted">{tr('With fewer than 30 papers, read the verdicts as hints, not rules.')}</p>}
                  <div className="table-wrap ia-wrap">
                    <table className="table ia-table">
                      <thead><tr><th>{tr('Item')}</th><th>{tr('Key')}</th><th>{tr('Difficulty')}</th><th>{tr('Discrimination')}</th><th>{tr('Choices (* = key)')}</th><th>{tr('Verdict')}</th></tr></thead>
                      <tbody>
                        {res.items.map((it) => (
                          <tr key={it.n}>
                            <td className="num">{it.n}</td>
                            <td><b>{it.key || '–'}</b></td>
                            <td>{it.p === null || it.p === undefined ? '–' : <>{it.p.toFixed(2)}<small>{tr(it.pLabel)}</small></>}</td>
                            <td>{it.D === null || it.D === undefined ? '–' : <>{it.D.toFixed(2)}<small>{tr(it.DLabel)}</small></>}</td>
                            <td className="ia-choices">{counts(it) || '–'}</td>
                            <td>
                              {it.verdict ? <span className={`chip ${it.verdict === 'Keep' ? 'good' : it.verdict === 'Revise' ? 'warn' : 'bad'}`}>{tr(it.verdict)}</span> : <span className="muted">–</span>}
                              {it.notes.map((n, i) => <small key={i} className="ia-note">{tr(n)}</small>)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted">{tr('Difficulty = share of learners who got the item right. Discrimination = right in the top 27% minus right in the bottom 27%, divided by the group size. Keep: discrimination 0.30 or more and difficulty 0.20 to 0.90. Revise: 0.20 to 0.29, a very easy or very difficult item, or a choice nobody picked. Discard: below 0.20. Bonus and void items are not analysed. KR-20 (reliability) = k/(k-1) × (1 − Σpq ÷ variance of the scores), with every counted item worth 1: 0.90 or more excellent, 0.80 good, 0.70 acceptable, 0.60 questionable, 0.50 poor, below that unacceptable. A short quiz usually gives a lower KR-20.')}</p>
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
