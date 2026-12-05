import { Fragment, useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { useT } from '../components/LangContext.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listScores, listPics } from '../lib/scoreStore.js'
import { renderPicBytes, sheetRecords } from '../lib/sheetPics.js'
import { checkedRows, addCheckedSheets } from '../lib/checkedXlsx.js'
import CheckedSheetsDialog from '../components/CheckedSheetsDialog.jsx'
import { getMeta, setMeta } from '../db/db.js'
import { classLabel } from '../lib/classes.js'
import { getCurrentTest, setCurrentTest, pickCurrent } from '../lib/currentTest.js'
import { useFlow } from '../lib/flow.js'
import { testLabel } from '../lib/fileNames.js'
import { testName } from '../lib/tests.js'
import { cleanPass, DEFAULT_PASS } from '../lib/mps.js'
import PackageBody from '../components/PackageBody.jsx'
import { loadGradeSettings } from '../lib/gradeStore.js'
import { gradeFn } from '../lib/transmute.js'
import { PACKAGE_TABS, buildPackage, packageWorkbook, packageFileName } from '../lib/resultsPackage.js'
import { fitsTemplate, packageFromTemplate } from '../lib/resultsTemplate.js'
import { loadTemplate } from '../lib/ecrTemplateFiles.js'
import { savedEntry, saveRecord, listSaved } from '../lib/resultsSaved.js'
import './resultsPage.css'
import './trPage.css'
import './mpsPage.css'
import './itemAnalysis.css'
import './competencyPage.css'
import './resultsCompact.css'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// Results (results S1): the five results of one test on tabs, in the layout of TR.xlsx, and "Save package" = one Excel file with all five.
// 1 Students raw scores  2 Correct responses  3 MPS  4 Item analysis  5 Competencies analysis
export default function ResultsPage({ school, schoolDone, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [testId, setTestId] = useState('')
  const [records, setRecords] = useState([])
  const [tab, setTab] = useState('raw')
  const [markText, setMarkText] = useState(String(DEFAULT_PASS))
  const [head, setHead] = useState('')
  const [gradeSet, setGradeSet] = useState(null)
  const [note, setNote] = useState('')
  const [savedAt, setSavedAt] = useState('')
  const [viewOpen, setViewOpen] = useState(false) // the checked answer sheets pop-up (sheets S1)
  const [saving, setSaving] = useState(false)
  const pass = cleanPass(markText)

  useEffect(() => { loadGradeSettings().then(setGradeSet).catch(() => {}) }, [])
  useEffect(() => { getMeta('passPct').then((v) => { if (v) setMarkText(String(v)) }).catch(() => {}); getMeta('trHead').then((v) => { if (v) setHead(String(v)) }).catch(() => {}); getMeta('resultsTab').then((v) => { if (PACKAGE_TABS.some((t) => t.id === v)) setTab(v) }).catch(() => {}) }, [])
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
  useEffect(() => { if (testId) listScores(testId).then(setRecords).catch(() => setRecords([])); else setRecords([]) }, [testId])

  const test = tests.find((t) => t.id === testId) || null
  useEffect(() => { if (testId) setCurrentTest(testId) }, [testId]) // every step remembers the same test
  const flow = useFlow(test)
  const cls = test ? classes.find((c) => c.id === test.classId) || null : null
  const pkg = useMemo(() => (test ? buildPackage({ test, learners: learners.filter((l) => l.classId === test.classId), records, pass, grade: gradeFn(gradeSet, test.schoolYear) }) : null), [test, learners, records, pass, gradeSet])
  const res = pkg?.res
  const noScores = !!res && res.scored.length === 0

  const savePass = () => { const v = cleanPass(markText); setMarkText(String(v)); setMeta('passPct', String(v)).catch(() => {}) }
  const saveHead = () => { const v = head.trim(); setHead(v); setMeta('trHead', v).catch(() => {}) }
  const pickTab = (id) => { setTab(id); setMeta('resultsTab', id).catch(() => {}) }
  // Save package = the Excel file (the TR.xlsx template filled in, plus the sheets it does not have) AND a record in the database, listed in Reports > Saved results.
  const savePackage = async () => {
    setNote(''); setSaving(true)
    let bytes
    try { bytes = fitsTemplate(pkg) ? await packageFromTemplate(await loadTemplate('TR'), { pkg, school, test, cls, head }) : packageWorkbook({ pkg, school, test, cls, head }) } catch { bytes = packageWorkbook({ pkg, school, test, cls, head }) } // no template or one that does not fit: the plain file
    // sheets S1: the checked answer sheets (answers of every learner, and the pictures when they were kept) go in the same file
    let sheetsAdded = 0
    try {
      const mates = learners.filter((l) => l.classId === test.classId)
      const rows = await checkedRows({ test, records, learners: mates, pics: await listPics(test.id), render: renderPicBytes })
      bytes = await addCheckedSheets(bytes, { school, test, cls, head, rows }); sheetsAdded = rows.length
    } catch { /* the package is saved without them */ }
    const file = packageFileName(test, cls, year)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([bytes], { type: XLSX_TYPE }))
    a.download = file
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    setSaving(false)
    try { await saveRecord(savedEntry({ test, label: testLabel(classes, test, year), file, pkg, pass, head })); setSavedAt(test.id); setNote(tr('Saved. The package is also in Reports > Saved results.') + (sheetsAdded ? ` ${fmt(sheetsAdded === 1 ? '1 checked answer sheet is in the file.' : '{n} checked answer sheets are in the file.', { n: sheetsAdded })}` : '')) } catch { setNote(tr('The Excel file was saved, but the record could not be kept in the database.')) }
  }
  useEffect(() => { setNote(''); setSavedAt('') }, [testId])
  useEffect(() => { if (testId) listSaved().then((l) => { if (l.some((x) => x.id === testId)) setSavedAt(testId) }).catch(() => {}) }, [testId])


  return (
    <section className="page wide">
      <PageHeader id="results" onGo={onGo} hints={flow.hints} />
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
          <div className="rs-bar">
            <label className="field rs-test"><span className="field-label">{tr('Test')}</span>
              <select value={testId} onChange={(e) => setTestId(e.target.value)}>{tests.map((t) => <option key={t.id} value={t.id}>{testLabel(classes, t, year)}</option>)}</select>
            </label>
            <label className="field rs-mark"><span className="field-label">{tr('Passing mark (%)')}</span>
              <input type="text" inputMode="decimal" value={markText} onChange={(e) => setMarkText(e.target.value)} onBlur={savePass} />
            </label>
            <label className="field rs-head"><span className="field-label">{tr('Noted by (school head)')}</span>
              <input type="text" value={head} onChange={(e) => setHead(e.target.value)} onBlur={saveHead} placeholder={tr('Name')} />
            </label>
            <button type="button" className="btn" disabled={!pkg || noScores || saving} onClick={savePackage}>{saving ? tr('Working…') : tr('Save')}</button>
          </div>
          {note && <p className="save-note rs-note" role="status">{note}</p>}
          {res && (
            <div className="rs-stats">
              <div className="rs-stat"><b>{res.scored.length}<small>/{res.rows.length}</small></b><span>{tr('Learners with a score')}</span></div>
              {res.summary.n > 0 && <div className="rs-stat"><b>{res.summary.mps}%</b><span>MPS</span></div>}
              {res.summary.n > 0 && <div className="rs-stat"><b>{res.summary.passCount}<small>/{res.summary.n}</small></b><span>{tr('passing')}</span></div>}
              {res.counts.absent + res.counts.excused > 0 && <div className="rs-stat"><b>{res.counts.absent + res.counts.excused}</b><span>{tr('Absent or excused')}</span></div>}
              {res.counts.none > 0 && <div className="rs-stat warn"><b>{res.counts.none}</b><span>{tr('Without a score')}</span></div>}
              <div className="rs-stat-tags">
                {cls && <span className="chip">{tr(classLabel(cls))}</span>}
                {savedAt === testId && <span className="chip good">{tr('Saved in Reports')}</span>}
                {sheetRecords(records).length > 0 && <button type="button" className="chip rs-sheets" onClick={() => setViewOpen(true)}>{tr('Checked answer sheets')} · {sheetRecords(records).length}</button>}
              </div>
            </div>
          )}
          {noScores ? (
            <p className="muted">{tr('No scores for this test yet. Check the papers (Test Checker > Check) or type scores on the Class record.')}</p>
          ) : res && (
            <>
              <div className="rs-tabs" role="group" aria-label={tr('Results')}>
                {PACKAGE_TABS.map((t) => <button type="button" key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => pickTab(t.id)}>{tr(t.label)}</button>)}
              </div>
              <PackageBody pkg={pkg} tab={tab} />
              <p className="muted rs-foot">{tr('Save package puts the results in one Excel file made from the DepEd TR sheet, with extra sheets for the raw scores, item analysis, the checked answer sheets and more, and keeps a record in Reports > Saved results.')}</p>
            </>
          )}
        </div>
      )}
      {viewOpen && test && <CheckedSheetsDialog school={school} test={test} cls={cls} learners={learners.filter((l) => l.classId === test.classId)} records={records} onChange={setRecords} onClose={() => setViewOpen(false)} />}
    </section>
  )
}
