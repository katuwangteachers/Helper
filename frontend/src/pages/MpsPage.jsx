import { useEffect, useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { useT } from '../components/LangContext.jsx'
import { listTests } from '../lib/testStore.js'
import { listClasses, listAllLearners } from '../lib/classStore.js'
import { listScores } from '../lib/scoreStore.js'
import { getMeta, setMeta } from '../db/db.js'
import { TERMS } from '../lib/school.js'
import { GROUPS, DEFAULT_PASS, cleanPass, collectPapers, groupPapers, needsHelp, mpsCsv, trendOf, compareSections } from '../lib/mps.js'
import { classLabel } from '../lib/classes.js'
import ReportButtons from '../components/ReportPrint.jsx'
import { mpsDoc } from '../lib/reportDoc.js'
import './mpsPage.css'

// MPS and levels (s23), also shown as the Results step. Mean percentage score, DepEd mastery level, score spread and passing rate
// from the papers saved on the Check page and the scores typed on the Class record. Absent, excused and no-key papers are left out.
export default function MpsPage({ id = 'report-mps', school, schoolDone, onGo }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many, o = {}) => fmt(n === 1 ? one : many, { n, ...o })
  const year = school.schoolYear
  const [tests, setTests] = useState([])
  const [classes, setClasses] = useState([])
  const [learners, setLearners] = useState([])
  const [scores, setScores] = useState([])
  const [by, setBy] = useState('test')
  const [term, setTerm] = useState('all')
  const [passText, setPassText] = useState(String(DEFAULT_PASS))
  const [pick, setPick] = useState('')
  const pass = cleanPass(passText)

  useEffect(() => {
    (async () => {
      const saved = await getMeta('passPct'); if (saved) setPassText(String(saved))
    })().catch(() => {})
  }, [])
  useEffect(() => {
    (async () => {
      const [ts, cl, lr] = await Promise.all([listTests(year), listClasses(year), listAllLearners()])
      setTests(ts); setClasses(cl); setLearners(lr)
      setScores((await Promise.all(ts.map((t) => listScores(t.id)))).flat())
    })().catch(() => {})
  }, [year])

  const { papers, left } = useMemo(() => collectPapers({ tests, classes, scores, learners, term }), [tests, classes, scores, learners, term])
  const groups = useMemo(() => groupPapers(papers, by, pass), [papers, by, pass])
  const sel = groups.find((g) => g.key === pick) || groups[0] || null
  const all = useMemo(() => groupPapers(papers.map((p) => ({ ...p, test: { ...p.test, id: 'all' } })), 'test', pass)[0] || null, [papers, pass])
  const help = sel ? needsHelp(sel, pass) : []
  const maxBin = sel ? Math.max(1, ...sel.bins.map((b) => b.count)) : 1
  const byLabel = GROUPS.find((g) => g.id === by).label

  // Trend (by Test or Class): every test of that class, all terms. Compare (by Test or Subject): sections that took the same subject.
  const everything = useMemo(() => collectPapers({ tests, classes, scores, learners, term: 'all' }).papers, [tests, classes, scores, learners])
  const first = sel?.papers[0] || null
  const trend = useMemo(() => {
    if (!first || (by !== 'test' && by !== 'class')) return null
    const t = trendOf(everything, first.test.classId)
    return { ...t, label: first.cls ? classLabel(first.cls) : 'this class' }
  }, [everything, first, by])
  const compare = useMemo(() => {
    if (!first || (by !== 'test' && by !== 'subject')) return null
    const groups2 = compareSections(everything, first.test.subject, by === 'test' ? first.test.term : term === 'all' ? '' : term)
    return { groups: groups2, label: `${(first.test.subject || '').trim() || '(No subject)'}${by === 'test' ? `, Term ${first.test.term}` : ''}` }
  }, [everything, first, by, term])
  const maxMps = 100
  const doc = useMemo(() => (groups.length ? mpsDoc({ groups, sel, byLabel, term, pass, year, trend, compare }) : null), [groups, sel, byLabel, term, pass, year, trend, compare])
  const savePass = () => { const v = cleanPass(passText); setPassText(String(v)); setMeta('passPct', String(v)).catch(() => {}) }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([mpsCsv(groups, byLabel)], { type: 'text/csv;charset=utf-8' }))
    a.download = `MPS by ${byLabel.toLowerCase()} - ${year || 'school year'}.csv`
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  const skipText = [left.absent ? fmt('{n} absent or excused', { n: left.absent }) : '', left.noKey ? fmt('{n} with no score yet (no answer key)', { n: left.noKey }) : ''].filter(Boolean).join(` ${tr('and')} `)

  return (
    <section className="page wide">
      <PageHeader id={id} onGo={onGo} />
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
            <div className="mps-bar">
              <label className="field"><span className="field-label">{tr('Group by')}</span>
                <select value={by} onChange={(e) => { setBy(e.target.value); setPick('') }}>{GROUPS.map((g) => <option key={g.id} value={g.id}>{tr(g.label)}</option>)}</select>
              </label>
              <label className="field"><span className="field-label">{tr('Term')}</span>
                <select value={term} onChange={(e) => { setTerm(e.target.value); setPick('') }}><option value="all">{tr('All terms')}</option>{TERMS.map((t) => <option key={t.value} value={t.value}>{tr(t.en)}</option>)}</select>
              </label>
              <label className="field mps-pass"><span className="field-label">{tr('Passing mark (%)')}</span>
                <input type="text" inputMode="decimal" value={passText} onChange={(e) => setPassText(e.target.value)} onBlur={savePass} />
              </label>
              <button type="button" className="btn secondary" disabled={!groups.length} onClick={download}>{tr('Download (CSV)')}</button>
              <ReportButtons school={school} doc={doc} fileName={`MPS by ${byLabel.toLowerCase()} - ${year || 'school year'}`} />
            </div>
            {all && (
              <div className="chips">
                <span className="chip">{pl(all.n, '{n} paper used', '{n} papers used')}</span>
                <span className="chip">{tr('All papers MPS')} <b>{all.mps}%</b></span>
                <span className="chip">{all.level}</span>
                <span className="chip">{tr('passing rate')} <b>{all.passRate}%</b></span>
              </div>
            )}
            {skipText && <p className="muted">{tr('Left out:')} {skipText}.</p>}
            {!groups.length ? (
              <p className="muted">{fmt('No scores for {w} yet. Check the papers (Test Checker > Check) and press Save, or type scores on the Class record.', { w: term === 'all' ? tr('this school year') : tr(`Term ${term}`) })}</p>
            ) : (
              <div className="table-wrap mps-wrap">
                <table className="table mps-table">
                  <thead><tr><th>{tr(byLabel)}</th><th>{tr('Papers')}</th><th>MPS</th><th>{tr('Level')}</th><th>{tr('Passing')}</th><th>{tr('Lowest')}</th><th>{tr('Highest')}</th></tr></thead>
                  <tbody>
                    {groups.map((g) => (
                      <tr key={g.key} className={sel && g.key === sel.key ? 'on' : ''}>
                        <td><button type="button" className="mps-pick" onClick={() => setPick(g.key)}>{tr(g.label)}</button>{by !== 'test' && g.tests > 1 && <small>{fmt('{n} tests', { n: g.tests })}</small>}</td>
                        <td className="num">{g.n}</td>
                        <td><b>{g.mps}%</b></td>
                        <td>{g.level}</td>
                        <td>{g.passRate}%</td>
                        <td>{g.low}%</td>
                        <td>{g.high}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted">{tr("MPS = the mean of the learners' percentage scores. Levels: DepEd mastery scale (96-100 Mastered, 86-95 Closely approximating mastery, 66-85 Moving towards mastery, 35-65 Low mastery, 15-34 Very low mastery, 0-14 Absolutely no mastery). Passing = percentage at or above the passing mark. A group pools every paper in it.")}</p>
          </div>

          {sel && (
            <div className="card">
              <h3 className="mps-title">{tr(sel.label)}</h3>
              <div className="mps-hero">
                <div className="mps-big"><b>{sel.mps}%</b><span>MPS</span></div>
                <div>
                  <p className="mps-level">{sel.level}</p>
                  <div className="chips">
                    <span className="chip">{pl(sel.n, '{n} paper', '{n} papers')}</span>
                    <span className="chip">{tr('median')} <b>{sel.median}%</b></span>
                    {sel.sd !== null && <span className="chip">SD <b>{sel.sd}</b></span>}
                    <span className="chip">{tr('highest')} <b>{sel.high}%</b></span>
                    <span className="chip">{tr('lowest')} <b>{sel.low}%</b></span>
                    <span className={`chip ${sel.passRate >= 75 ? 'good' : 'warn'}`}>{tr('passing')} <b>{sel.passCount} {tr('of')} {sel.n} ({sel.passRate}%)</b></span>
                  </div>
                </div>
              </div>

              <h4 className="mps-sub">{tr('Score spread')}</h4>
              <div className="mps-chart" role="img" aria-label={tr('Number of papers in each ten-point score range')}>
                {sel.bins.map((b) => (
                  <div key={b.from} className="mps-col">
                    <span className="mps-count">{b.count || ''}</span>
                    <div className={`mps-bar-fill ${b.to < pass ? 'under' : ''}`} style={{ height: `${(b.count / maxBin) * 100}%` }} />
                    <span className="mps-x">{b.from}{b.to === 100 ? '+' : ''}</span>
                  </div>
                ))}
              </div>
              <p className="muted">{tr('Each bar counts the papers in a ten-point range of percentage score. Bars under the passing mark are shaded.')}</p>

              <h4 className="mps-sub">{tr('Proficiency levels')}</h4>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>{tr('Level')}</th><th>{tr('Score range')}</th><th>{tr('Papers')}</th><th>{tr('Share')}</th></tr></thead>
                  <tbody>{sel.levels.map((l) => <tr key={l.label}><td>{l.label}</td><td>{l.range}%</td><td className="num">{l.count}</td><td>{l.share}%</td></tr>)}</tbody>
                </table>
              </div>

              <h4 className="mps-sub">{tr('Needs help first')}</h4>
              {help.length ? (
                <div className="table-wrap short">
                  <table className="table">
                    <thead><tr><th>{tr('Learner')}</th>{by !== 'test' && <th>{tr('Test')}</th>}<th>{tr('Score')}</th><th>%</th></tr></thead>
                    <tbody>{help.map((h, i) => <tr key={i}><td>{tr(h.name)}</td>{by !== 'test' && <td>{h.test}</td>}<td>{h.score}/{h.total}</td><td>{h.pct}%</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <p className="muted">{fmt('Everyone is at or above the passing mark ({p}%).', { p: pass })}</p>}
              {sel.papers.filter((p) => p.pct < pass).length > help.length && <p className="muted">{fmt('Showing the {a} lowest of {b} below the passing mark.', { a: help.length, b: sel.papers.filter((p) => p.pct < pass).length })}</p>}
            </div>
          )}

          {trend && trend.tests.length > 0 && (
            <div className="card">
              <h3 className="mps-title">{tr('Trend across tests')}: {tr(trend.label)}</h3>
              {trend.tests.length < 2 ? <p className="muted">{tr('Only one test has scores for this class so far. A trend needs at least two.')}</p> : (
                <>
                  <div className="table-wrap"><table className="table">
                    <thead><tr><th>{tr('Test')}</th><th>{tr('Term')}</th><th>{tr('Papers')}</th><th>MPS</th><th>{tr('Change')}</th><th>{tr('Passing')}</th></tr></thead>
                    <tbody>{trend.tests.map((x) => (
                      <tr key={x.key}><td>{tr(x.label)}</td><td>{x.term}</td><td className="num">{x.n}</td>
                        <td><div className="mps-meter"><i className={x.mps >= pass ? '' : 'under'} style={{ width: `${Math.min(100, (x.mps / maxMps) * 100)}%` }} /></div><b>{x.mps}%</b></td>
                        <td>{x.delta === null ? '' : <span className={`chip ${x.delta > 0 ? 'good' : x.delta < 0 ? 'bad' : ''}`}>{x.delta > 0 ? '▲ +' : x.delta < 0 ? '▼ ' : ''}{x.delta}</span>}</td>
                        <td>{x.passRate}%</td></tr>
                    ))}</tbody></table></div>
                  {trend.terms.length > 1 && <div className="chips">{trend.terms.map((x) => <span key={x.term} className="chip">{tr(`Term ${x.term}`)} MPS <b>{x.mps}%</b></span>)}</div>}
                  <p className="muted">{tr('Tests are in the order they were made, term first. Change = MPS minus the test before it. All terms are used here, whatever the Term box says.')}</p>
                </>
              )}
            </div>
          )}

          {compare && (
            <div className="card">
              <h3 className="mps-title">{tr('Sections compared')}: {tr(compare.label)}</h3>
              {compare.groups.length < 2 ? <p className="muted">{tr(by === 'test' ? 'Only one section has scores for this subject and term so far. Comparing needs two or more.' : 'Only one section has scores for this subject so far. Comparing needs two or more.')}</p> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>{tr('Section')}</th><th>{tr('Papers')}</th><th>MPS</th><th>{tr('Level')}</th><th>{tr('Passing')}</th></tr></thead>
                  <tbody>{compare.groups.map((g) => (
                    <tr key={g.key}><td>{tr(g.label)}</td><td className="num">{g.n}</td>
                      <td><div className="mps-meter"><i className={g.mps >= pass ? '' : 'under'} style={{ width: `${Math.min(100, g.mps)}%` }} /></div><b>{g.mps}%</b></td>
                      <td>{g.level}</td><td>{g.passRate}%</td></tr>
                  ))}</tbody></table></div>
              )}
              <p className="muted">{tr(by === 'test' ? 'Highest MPS first. Only tests of the same subject and term are compared.' : 'Highest MPS first. Only tests of the same subject are compared.')}</p>
            </div>
          )}
        </>
      )}
    </section>
  )
}
