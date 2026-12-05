import { Fragment } from 'react'
import { useT } from './LangContext.jsx'
import { countsText, MIN_PAPERS } from '../lib/itemAnalysis.js'

const TEXT_KEY = { 'MASTERED': 'Mastered', 'NEARLY MASTERED': 'Nearly mastered', 'NOT MASTERED': 'Not mastered' }
const CHIP = { 'MASTERED': 'good', 'NEARLY MASTERED': 'warn', 'NOT MASTERED': 'bad' }
const show = (v, suffix = '') => (v === null || v === undefined ? '' : `${v}${suffix}`)

// The five results of one test, one tab at a time (raw scores, correct responses, MPS, item analysis, competencies).
// Shared by Test Checker > Results and the page that opens a saved package.
export default function PackageBody({ pkg, tab }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const pl = (n, one, many, o = {}) => fmt(n === 1 ? one : many, { n, ...o })
  if (!pkg) return null
  const res = pkg.res, pass = pkg.pass
    const { sheet, items, rel, comps } = pkg
    const st = sheet.stats, cp = sheet.competencies, s = res.summary
    if (tab === 'raw') return (
      <>
        <div className="table-wrap rs-wrap">
          <table className="table">
            <thead><tr><th>#</th><th>{tr('Learner')}</th><th>LRN</th><th>{tr('Sex')}</th><th>{tr('Score')}</th><th>%</th>{res.hasGrade && <th>{tr('Grade')}</th>}<th>{tr('Level')}</th><th>{tr('Remark')}</th></tr></thead>
            <tbody>{res.rows.map((r, i) => (
              <tr key={r.learner.id}><td className="num">{i + 1}</td><td>{r.name}</td><td>{r.learner.lrn || ''}</td><td>{r.learner.sex || ''}</td><td>{r.score === null ? '' : `${r.score}/${r.total}`}</td><td>{r.pct === null ? '' : `${r.pct}%`}</td>{res.hasGrade && <td>{r.grade ?? ''}</td>}<td>{r.level}</td>
                <td><span className={`chip ${r.remark === 'Passed' ? 'good' : r.remark === 'Below passing' ? 'bad' : r.kind === 'absent' || r.kind === 'excused' ? 'warn' : ''}`}>{tr(r.remark)}</span></td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="muted">{tr('Learners with no score, absent and excused are listed with their remark and are not counted in the other tabs.')}{res.hasGrade ? ' ' + tr('Grade is the percent run through your transmutation table (Settings).') : ''}</p>
      </>
    )
    if (tab === 'correct') return (
      <>
        <div className="rs-split">
          <div className="table-wrap rs-ladder">
            <table className="table rs-t">
              <thead><tr><th>{tr('Highest possible score')}</th><th>{tr('Freq.')}</th><th>{tr('Score x Freq.')}</th><th>{tr('Correct')}</th><th>{tr('% Mastery')}</th><th>{tr('Interpretation')}</th></tr></thead>
              <tbody>{sheet.ladder.map((r) => (
                <tr key={r.score} className={r.f === 0 && r.e === null ? 'rs-dim' : ''}>
                  <td className="rs-n"><b>{r.score}</b></td><td className="rs-n">{r.f || ''}</td><td className="rs-n">{r.f ? r.d : ''}</td><td className="rs-n">{show(r.e)}</td><td className="rs-n">{show(r.pct, '%')}</td>
                  <td>{r.text ? <span className={`rs-int ${CHIP[r.text] || ''}`}>{tr(TEXT_KEY[r.text])}</span> : ''}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr><th>{tr('Total')}</th><th className="rs-n">{sheet.totals.f}</th><th className="rs-n">{sheet.totals.d}</th><th className="rs-n">{show(sheet.totals.e)}</th><th /><th /></tr></tfoot>
            </table>
          </div>
          <aside className="rs-side">
            <div className="rs-tiles">
              <div className="rs-tile"><b>{st.highestPossible}</b><span>{tr('Highest possible score')}</span></div>
              <div className="rs-tile"><b>{st.highest}</b><span>{tr('Highest score obtained')}</span></div>
              <div className="rs-tile"><b>{st.lowest}</b><span>{tr('Lowest score obtained')}</span></div>
              <div className="rs-tile"><b>{st.cases}</b><span>{tr('Total cases')}</span></div>
              <div className="rs-tile wide"><b>{st.totalCorrect}</b><span>{tr('Total no. of correct responses')}</span></div>
            </div>
            <div className="rs-panel">
              <dl className="rs-bands"><dt>0% - 49%</dt><dd><span className="rs-int bad">{tr('Not mastered')}</span></dd><dt>50% - 74%</dt><dd><span className="rs-int warn">{tr('Nearly mastered')}</span></dd><dt>75% - 100%</dt><dd><span className="rs-int good">{tr('Mastered')}</span></dd></dl>
            </div>
          </aside>
        </div>
        {!sheet.eReady && <p className="muted">{tr('"No. of correct response" needs checked papers with answers, so it is empty here.')}</p>}
        {sheet.notes.filter((n) => !/competenc/i.test(n)).map((n) => <p key={n} className="muted tr-note">{tr(n)}</p>)}
        {sheet.balanced === true && <span className="chip good">{tr('Totals match')}</span>}
        {sheet.balanced === false && <span className="chip bad">{tr('Totals do not match')}</span>}
      </>
    )
    if (tab === 'mps') {
      const maxBin = Math.max(1, ...s.bins.map((b) => b.count))
      return (
        <>
          <div className="mps-hero">
            <div className="mps-big"><b>{show(st.mps, '%')}</b><span>MPS</span></div>
            <div>
              <p className="mps-level">{st.level}</p>
              <div className="chips">
                <span className="chip">{pl(s.n, '{n} learner', '{n} learners')}</span>
                <span className={`chip ${s.passRate >= 75 ? 'good' : 'warn'}`}>{tr('passing')} <b>{s.passCount} {tr('of')} {s.n} ({s.passRate}%)</b></span>
                {s.median !== null && <span className="chip">{tr('median')} <b>{s.median}%</b></span>}
                {res.mpsGrade !== null && <span className="chip">{tr('Grade')} <b>{res.mpsGrade}</b></span>}
              </div>
            </div>
          </div>
          <div className="rs-split rs-mps">
            <div>
              <h4 className="rs-h">{tr('Computation')}</h4>
              <div className="rs-tiles two">
                <div className="rs-tile"><small>Score(F)/N</small><span>{tr('Mean')}</span><b>{show(st.mean)}</b></div>
                <div className="rs-tile"><small>{tr('Square root of mean')}</small><span>{tr('Standard deviation')}</span><b>{show(st.sqrtMean)}</b></div>
                <div className="rs-tile"><small>Mean/{tr('No. of items')} x100</small><span>{tr('Mean percentage score')}</span><b>{show(st.mps, '%')}</b></div>
                <div className="rs-tile"><small>F(above the mean)/N x100</small><span>{tr('Score on or above the mean')}</span><b>{show(st.aboveMean, '%')}</b></div>
                <div className="rs-tile wide"><small>MPS/2+50</small><span>{tr('Tabulated mean')}</span><b>{show(st.tabulatedMean)}</b></div>
              </div>
              <div className="rs-panel" style={{ marginTop: 12 }}>
                <dl className="rs-bands">{sheet.bands.map((b) => (<Fragment key={b.id}><dt>{b.label} <span className="muted">({b.from}-{b.to})</span></dt><dd><b>{show(b.pct, '%')}</b> <span className="muted">({b.count})</span></dd></Fragment>))}</dl>
              </div>
            </div>
            <div>
              <h4 className="rs-h">{tr('Mastery level for test results')}</h4>
              <div className="table-wrap">
                <table className="table rs-t">
                  <thead><tr><th>{tr('Description')}</th><th>{tr("Range of learner's score")}</th><th>{tr('No.')}</th><th>%</th></tr></thead>
                  <tbody>{sheet.levels.rows.map((r) => <tr key={r.label}><td>{tr(r.label)}</td><td>{r.range}</td><td className="rs-n">{r.count}</td><td className="rs-n">{r.pct}%</td></tr>)}</tbody>
                  <tfoot><tr><th>{tr('Total')}</th><th>-</th><th className="rs-n">{sheet.levels.count}</th><th className="rs-n">{sheet.levels.pct}%</th></tr></tfoot>
                </table>
              </div>
            </div>
          </div>
          <h4 className="mps-sub">{tr('Score spread')}</h4>
          <div className="mps-chart" role="img" aria-label={tr('Number of papers in each ten-point score range')}>
            {s.bins.map((b) => (
              <div key={b.from} className="mps-col"><span className="mps-count">{b.count || ''}</span><div className={`mps-bar-fill ${b.to < pass ? 'under' : ''}`} style={{ height: `${(b.count / maxBin) * 100}%` }} /><span className="mps-x">{b.from}{b.to === 100 ? '+' : ''}</span></div>
            ))}
          </div>
          <p className="muted">{tr('Each bar counts the papers in a ten-point range of percentage score. Bars under the passing mark are shaded.')}</p>
        </>
      )
    }
    if (tab === 'items') return items.papers === 0 ? (
      <p className="muted">{tr('No checked papers are saved for this test yet. Check the papers (Test Checker > Check) and press Save. Typed scores are not used here because they have no answers.')}</p>
    ) : (
      <>
        <div className="chips">
          <span className="chip">{pl(items.papers, '{n} paper used', '{n} papers used')}</span>
          {items.enough && <span className="chip">{fmt('upper and lower groups of {n}', { n: items.k })}</span>}
          {items.enough && <span className="chip good">{items.summary.keep} {tr('keep')}</span>}
          {items.enough && <span className="chip warn">{items.summary.revise} {tr('revise')}</span>}
          {items.enough && <span className="chip bad">{items.summary.discard} {tr('discard')}</span>}
          {rel && rel.value !== null && <span className={`chip ${rel.value >= 0.7 ? 'good' : rel.value >= 0.5 ? 'warn' : 'bad'}`}>KR-20 <b>{rel.value.toFixed(2)}</b> {tr(rel.label)}</span>}
        </div>
        {!items.enough && <p className="print-warn">{pl(items.papers, 'Only {n} paper so far. Difficulty is shown, but discrimination and verdicts need at least {m} checked papers.', 'Only {n} papers so far. Difficulty is shown, but discrimination and verdicts need at least {m} checked papers.', { m: MIN_PAPERS })}</p>}
        <div className="table-wrap ia-wrap">
          <table className="table ia-table">
            <thead><tr><th>{tr('Item')}</th><th>{tr('Key')}</th><th>{tr('Difficulty')}</th><th>{tr('Discrimination')}</th><th>{tr('Choices (* = key)')}</th><th>{tr('Verdict')}</th></tr></thead>
            <tbody>{items.items.map((it) => (
              <tr key={it.n}>
                <td className="num">{it.n}</td><td><b>{it.key || '–'}</b></td>
                <td>{it.p === null || it.p === undefined ? '–' : <>{it.p.toFixed(2)}<small>{tr(it.pLabel)}</small></>}</td>
                <td>{it.D === null || it.D === undefined ? '–' : <>{it.D.toFixed(2)}<small>{tr(it.DLabel)}</small></>}</td>
                <td className="ia-choices">{countsText(it) || '–'}</td>
                <td>{it.verdict ? <span className={`chip ${it.verdict === 'Keep' ? 'good' : it.verdict === 'Revise' ? 'warn' : 'bad'}`}>{tr(it.verdict)}</span> : <span className="muted">–</span>}{it.notes.map((n, i) => <small key={i} className="ia-note">{tr(n)}</small>)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>
    )
    // comps
    return (
      <>
        <h4 className="rs-h">{tr('Competency performance analysis')}</h4>
        {cp.rows.length > 0 ? (
          <div className="table-wrap rs-comp">
            <table className="table rs-t">
              <thead><tr><th>{tr('Learning competencies')}</th><th>{tr('Item placement')}</th><th>{tr('Total test items')}</th><th>{tr('Total score')}</th><th>{tr('Mean')}</th><th>{tr('Mean percentage score')}</th><th>{tr('Variance')}</th><th>{tr('Standard deviation')}</th></tr></thead>
              <tbody>{cp.rows.map((r) => (
                <tr key={r.key}>
                  <td className="rs-name">{r.code ? <small>{r.code}</small> : null}{r.name}</td>
                  <td className="rs-n">{r.placement}</td><td className="rs-n">{r.totalItems}</td><td className="rs-n">{r.totalScore}</td><td className="rs-n">{r.mean}</td>
                  <td className="rs-n"><span className={`rs-int ${r.tone === 'good' ? 'good' : r.tone === 'mid' ? 'warn' : 'bad'}`}>{r.meanPct}%</span></td>
                  <td className="rs-n">{r.variance}</td><td className="rs-n">{r.sd}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">{tr('Set the competencies and their item numbers on the Test page, and check the papers, to see this table.')}</p>}
        {cp.conclusion && <p className="rs-conclusion">{cp.conclusion}</p>}
        {comps.hasTags && (
          <>
            <h4 className="rs-h">{tr('Least mastered first')}</h4>
            <div className="table-wrap cp-wrap"><table className="table cp-table">
              <thead><tr><th>{tr('Competency')}</th><th>{tr('Items')}</th><th>{tr('% correct')}</th><th>{tr('Below mastery')}</th><th>{tr('Status')}</th></tr></thead>
              <tbody>{comps.rows.map((r) => (
                <tr key={r.key}><td>{r.name}<small>{[r.code, r.level].filter(Boolean).join(' · ')}</small></td><td className="num">{r.items}</td>
                  <td><div className="cp-meter"><i className={r.mastered ? '' : 'under'} style={{ width: `${r.pct}%` }} /></div><b>{r.pct}%</b></td><td className="num">{r.below.length}</td>
                  <td>{r.mastered ? <span className="chip good">{tr('Mastered')}</span> : r.first ? <span className="chip bad">{tr('Reteach first')}</span> : <span className="chip warn">{tr('Reteach')}</span>}</td></tr>
              ))}</tbody>
            </table></div>
            <h4 className="rs-h">{tr('Intervention list')}</h4>
            {comps.intervention.length ? (
              <div className="table-wrap cp-wrap"><table className="table">
                <thead><tr><th>{tr('Learner')}</th><th>{tr('Below mastery in')}</th><th>{tr('Competencies (lowest first)')}</th></tr></thead>
                <tbody>{comps.intervention.map((e) => (
                  <tr key={e.learnerId}><td>{e.name}</td><td className="num">{e.count}</td><td><div className="cp-list">{e.list.map((c, i) => <span key={i} className="chip">{c.name} <b>{c.pct}%</b></span>)}</div></td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="muted">{tr('No learner is below the mastery mark in any competency.')}</p>}
          </>
        )}
      </>
    )
}
