import { useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { useLang } from '../components/LangContext.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listScores } from '../lib/scoreStore.js'
import { getMeta, setMeta } from '../db/db.js'
import { TERMS } from '../lib/school.js'
import { testName } from '../lib/tests.js'
import { classLabel } from '../lib/classes.js'
import { testStem, classStem, fileOf } from '../lib/fileNames.js'
import { cleanPass } from '../lib/mps.js'
import { analyseCompetencies, competencyCsv, interventionCsv, MASTERY_DEFAULT } from '../lib/competency.js'
import ReportButtons from '../components/ReportPrint.jsx'
import { competencyDoc } from '../lib/reportDoc.js'
import './competencyPage.css'

// Competency report (s24): percent correct per competency, least mastered first ("Reteach first"), the learners below mastery
// for each one, and the intervention list. Uses the answers of checked papers; typed scores have no answers.
export default function CompetencyPage({ school, schoolDone, onGo }) {
  const { lang, t: tr } = useLang()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many, o = {}) => fmt(n === 1 ? one : many, { n, ...o })
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [recs, setRecs] = useState(new Map())
  const [classId, setClassId] = useState('')
  const [term, setTerm] = useState('all')
  const [testId, setTestId] = useState('all')
  const [markText, setMarkText] = useState(String(MASTERY_DEFAULT))
  const [pick, setPick] = useState('')
  const mastery = cleanPass(markText)

  useEffect(() => { getMeta('passPct').then((v) => { if (v) setMarkText(String(v)) }).catch(() => {}) }, [])
  useEffect(() => {
    (async () => {
      const [ts, cl, lr] = await Promise.all([listTests(year), listClasses(year), listAllLearners()])
      setTests(ts); setClasses(cl); setLearners(lr)
      const lists = await Promise.all(ts.map((t) => listScores(t.id)))
      setRecs(new Map(ts.map((t, i) => [t.id, lists[i]])))
      const withPapers = cl.find((c) => ts.some((t, i) => t.classId === c.id && lists[i].length))
      setClassId((id) => (cl.some((c) => c.id === id) ? id : withPapers?.id || cl[0]?.id || ''))
    })().catch(() => {})
  }, [year])

  const inClass = useMemo(() => tests.filter((t) => t.classId === classId && (term === 'all' || String(t.term) === term)), [tests, classId, term])
  const chosen = useMemo(() => (testId === 'all' ? inClass : inClass.filter((t) => t.id === testId)), [inClass, testId])
  const res = useMemo(() => analyseCompetencies({ tests: chosen, recordsByTest: recs, learners, mastery }), [chosen, recs, learners, mastery])
  const sel = res.rows.find((r) => r.key === pick) || res.rows.find((r) => !r.mastered) || res.rows[0] || null
  const cls = classes.find((c) => c.id === classId)

  const oneTest = testId === 'all' ? null : tests.find((t) => t.id === testId) || null
  const doc = useMemo(() => (res.hasTags ? competencyDoc({ res, cls, term, test: oneTest, mastery, year }) : null), [res, cls, term, oneTest, mastery, year])
  const saveMark = () => { const v = cleanPass(markText); setMarkText(String(v)); setMeta('passPct', String(v)).catch(() => {}) }
  const save = (text, name) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
    a.download = fileOf(oneTest ? testStem(oneTest, cls, year) : classStem(cls, term === 'all' ? '' : `Term ${term}`, year), name, 'csv')
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const status = (r) => (r.mastered ? <span className="chip good">{lang === 'fil' ? tr('Competency mastered') : 'Mastered'}</span> : r.first ? <span className="chip bad">{tr('Reteach first')}</span> : <span className="chip warn">{tr('Reteach')}</span>)
  const skip = res.skipped.typed + res.skipped.noKey + res.skipped.set

  return (
    <section className="page wide">
      <PageHeader id="report-competency" onGo={onGo} />
      {!schoolDone && (
        <div className="card banner">
          <p><strong>{tr('Set up your school first')}.</strong> {tr('It is printed on every answer sheet and report.')}</p>
          <button type="button" className="btn" onClick={() => onGo('school')}>{tr('Go to School')}</button>
        </div>
      )}
      {!tests.length ? (
        <div className="card empty"><p>{tr('No tests yet. Build a test, tag its competencies, print and check the papers first.')}</p><button type="button" className="btn" onClick={() => onGo('test')}>{tr('Go to Test')}</button></div>
      ) : (
        <>
          <div className="card">
            <div className="cp-bar">
              <label className="field"><span className="field-label">{tr('Class')}</span>
                <select value={classId} onChange={(e) => { setClassId(e.target.value); setTestId('all'); setPick('') }}>{classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select>
              </label>
              <label className="field"><span className="field-label">{tr('Term')}</span>
                <select value={term} onChange={(e) => { setTerm(e.target.value); setTestId('all'); setPick('') }}><option value="all">{tr('All terms')}</option>{TERMS.map((t) => <option key={t.value} value={t.value}>{tr(t.en)}</option>)}</select>
              </label>
              <label className="field"><span className="field-label">{tr('Test')}</span>
                <select value={testId} onChange={(e) => { setTestId(e.target.value); setPick('') }}><option value="all">{fmt('All tests ({n})', { n: inClass.length })}</option>{inClass.map((t) => <option key={t.id} value={t.id}>{testName(t)} · {tr(`Term ${t.term}`)}</option>)}</select>
              </label>
              <label className="field cp-mark"><span className="field-label">{tr('Mastery mark (%)')}</span>
                <input type="text" inputMode="decimal" value={markText} onChange={(e) => setMarkText(e.target.value)} onBlur={saveMark} />
              </label>
            </div>
            <div className="chips">
              <span className="chip">{pl(res.papers, '{n} checked paper used', '{n} checked papers used')}</span>
              <span className="chip">{pl(res.rows.length, '{n} competency', '{n} competencies')}</span>
              <span className="chip">{fmt('{n} below mastery', { n: res.rows.filter((r) => !r.mastered).length })}</span>
              <span className="chip">{pl(res.intervention.length, '{n} learner to help', '{n} learners to help')}</span>
            </div>
            {skip > 0 && <p className="muted">{tr('Left out:')} {[res.skipped.typed ? pl(res.skipped.typed, '{n} typed score or absent mark (no answers)', '{n} typed scores or absent marks (no answers)') : '', res.skipped.noKey ? pl(res.skipped.noKey, '{n} paper saved with no answer key', '{n} papers saved with no answer key') : '', res.skipped.set ? pl(res.skipped.set, '{n} paper of a set that needs a new shuffle', '{n} papers of a set that needs a new shuffle') : ''].filter(Boolean).join(', ')}.</p>}
            {res.papers === 0 ? (
              <p className="muted">{tr('No checked papers with answers for this choice yet. Check the papers (Test Checker > Check) and press Save.')}</p>
            ) : !res.hasTags ? (
              <p className="print-warn">{tr('These tests have no competencies yet. Add them on the Test page (upload the TOS or type them), then this report fills in.')}</p>
            ) : (
              <>
                {res.testsNoTags > 0 && <p className="muted">{pl(res.testsNoTags, '{n} test has no competencies; its items are in "(No competency)".', '{n} tests have no competencies; its items are in "(No competency)".')}</p>}
                <div className="table-wrap cp-wrap">
                  <table className="table cp-table">
                    <thead><tr><th>{tr('Competency')}</th><th>{tr('Items')}</th><th>{tr('Learners')}</th><th>{tr('% correct')}</th><th>{tr('Below mastery')}</th><th>{tr('Status')}</th></tr></thead>
                    <tbody>
                      {res.rows.map((r) => (
                        <tr key={r.key} className={sel && r.key === sel.key ? 'on' : ''}>
                          <td><button type="button" className="cp-pick" onClick={() => setPick(r.key)}>{r.name}</button><small>{[r.code, r.level].filter(Boolean).join(' · ')}</small></td>
                          <td className="num">{r.items}{r.items < 3 && <small>{tr('few items')}</small>}</td>
                          <td className="num">{r.learners}</td>
                          <td><div className="cp-meter"><i className={r.mastered ? '' : 'under'} style={{ width: `${r.pct}%` }} /></div><b>{r.pct}%</b></td>
                          <td className="num">{r.below.length}</td>
                          <td>{status(r)}</td>
                        </tr>
                      ))}
                      {res.untagged && (
                        <tr className="cp-none"><td>{tr('(No competency)')}<small>{tr('items with no competency')}</small></td><td className="num">{res.untagged.items}</td><td className="num">{res.untagged.learners}</td><td><b>{res.untagged.pct}%</b></td><td className="num">{res.untagged.below.length}</td><td /></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="muted">{tr('% correct = right answers divided by answers given on the items of that competency, over all checked papers. Mastered = at or above the mastery mark. Reteach first = the three lowest competencies under the mark. Blank and two-bubble answers count as wrong; void, bonus and no-key items are not counted. The mastery mark is the same box as the passing mark on MPS and levels.')}</p>
                <div className="actions"><button type="button" className="btn secondary" onClick={() => save(competencyCsv(res, mastery), 'Competencies')}>{tr('Download competencies (CSV)')}</button>
                  <ReportButtons school={school} doc={doc} fileName={`${oneTest ? testStem(oneTest, cls, year) : classStem(cls, term === 'all' ? '' : `Term ${term}`, year)} - Competency report`} /></div>
              </>
            )}
          </div>

          {res.hasTags && sel && (
            <div className="card">
              <h3 className="cp-title">{sel.name}{sel.code ? <small> [{sel.code}]</small> : null}</h3>
              <div className="chips"><span className="chip"><b>{sel.pct}%</b> {tr('correct')}</span><span className="chip">{pl(sel.items, '{n} item', '{n} items')}</span>{status(sel)}</div>
              <h4 className="cp-sub">{fmt('Learners below mastery ({a} of {b})', { a: sel.below.length, b: sel.learners })}</h4>
              {sel.below.length ? (
                <div className="table-wrap short"><table className="table"><thead><tr><th>{tr('Learner')}</th><th>{tr('Right')}</th><th>%</th></tr></thead>
                  <tbody>{sel.below.map((b) => <tr key={b.learnerId}><td>{b.name}</td><td>{b.right}/{b.of}</td><td>{b.pct}%</td></tr>)}</tbody></table></div>
              ) : <p className="muted">{fmt('Everyone is at or above the mastery mark ({p}%).', { p: mastery })}</p>}
            </div>
          )}

          {res.hasTags && (
            <div className="card">
              <h3 className="cp-title">{tr('Intervention list')}</h3>
              {res.intervention.length ? (
                <>
                  <div className="table-wrap cp-wrap"><table className="table">
                    <thead><tr><th>{tr('Learner')}</th><th>{tr('Below mastery in')}</th><th>{tr('Competencies (lowest first)')}</th></tr></thead>
                    <tbody>{res.intervention.map((e) => (
                      <tr key={e.learnerId}><td>{e.name}</td><td className="num">{e.count}</td>
                        <td><div className="cp-list">{e.list.map((c, i) => <span key={i} className="chip">{c.name} <b>{c.pct}%</b></span>)}</div></td></tr>
                    ))}</tbody></table></div>
                  <p className="muted">{tr('Learners with the most competencies below the mastery mark come first. Use it to group learners for remediation.')}</p>
                  <div className="actions"><button type="button" className="btn secondary" onClick={() => save(interventionCsv(res), 'Intervention list')}>{tr('Download intervention list (Excel CSV)')}</button></div>
                </>
              ) : <p className="muted">{tr('No learner is below the mastery mark in any competency.')}</p>}
            </div>
          )}
        </>
      )}
    </section>
  )
}
