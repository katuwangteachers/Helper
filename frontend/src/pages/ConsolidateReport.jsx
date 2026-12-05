import { bandOf, summary, analysis, PASSING_LINE } from '../lib/consolidateMatrix.js'
import './resultsPage.css'
import './consolidate.css'

// consolidator s6: the all-subjects report. Same layout as the Easential "Consolidated Test Result": subjects x grade levels, then the average with MPS bars and
// the comparative report; the analysis shows the written summary, the learning areas ranked and the grade-level comparison. Screen only here; Print / Excel use the same data (lib/consolidateMatrix.js).
const f2 = (x) => (x === null || x === undefined ? '' : Number(x).toFixed(2))
const dash = <span className="cs-empty">–</span>

function Meter({ mps, line = false }) {
  const b = bandOf(mps)
  return (
    <div className={line ? 'cs-meter line' : 'cs-meter'} role="img" aria-label={mps === null || mps === undefined ? '' : `${mps}%`}>
      {b && <i className={`cs-${b.id}`} style={{ width: `${Math.max(3, Math.min(100, mps))}%` }} />}
      <b style={{ left: '50%' }} /><b style={{ left: '75%' }} />
      {line && <b className="pass" style={{ left: `${PASSING_LINE}%` }} />}
    </div>
  )
}
const Legend = ({ tr, line = false }) => (
  <div className="cs-legend">
    <span><i className="cs-dot cs-good" />{tr('Mastered')} (75–100)</span><span><i className="cs-dot cs-mid" />{tr('Nearly Mastered')} (50–74)</span><span><i className="cs-dot cs-low" />{tr('Not Mastered')} (0–49)</span>
    {line && <span>┆ {PASSING_LINE} {tr('Moving Towards Mastery')}</span>}
  </div>
)
function Ring({ value, band }) {
  const size = 96, stroke = 9, r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, value))
  return (
    <svg className="cs-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }} role="img" aria-label={`${value}%`}>
      <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" className={`cs-${band.id}-stroke`} stroke={`var(--${band.id === 'good' ? 'good' : band.id === 'mid' ? 'accent' : 'red'})`} strokeDasharray={`${(p / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central">{Number(value).toFixed(2)}%</text>
    </svg>
  )
}

function Comparative({ s, m, tr }) {
  return (
    <aside className="cs-card" aria-label={tr('Comparative report')}>
      <div className="cs-hero">
        <Ring value={s.school} band={s.band} />
        <div><h4>{tr('Comparative report')}</h4><p>{tr('School-wide average MPS across all subjects')}</p><span className="chip">{tr(s.band.label)}</span></div>
      </div>
      <div className="cs-tiles">
        <div className="cs-tile good wide"><small>▲ {tr('Highest-performing subject')}</small><strong>{s.high.subj}</strong><b>{f2(s.high.avg.mps)}%</b></div>
        <div className="cs-tile bad wide"><small>▼ {tr('Lowest-performing subject')}</small><strong>{s.low.subj}</strong><b>{f2(s.low.avg.mps)}%</b></div>
        {s.gradeAvg.length > 1 && <>
          <div className="cs-tile"><small>▲ {tr('Top grade level')}</small><strong>{tr('Grade')} {s.topGrade.grade}</strong><b>{f2(s.topGrade.mps)}%</b></div>
          <div className="cs-tile"><small>▼ {tr('Lowest grade level')}</small><strong>{tr('Grade')} {s.lowGrade.grade}</strong><b>{f2(s.lowGrade.mps)}%</b></div>
        </>}
        <div className="cs-tile warn wide">
          <small>⚠ {s.needs.length ? `${tr('Needs intervention')} · ${s.needs.length} ${tr('below 50% MPS')}` : tr('No subject fell below 50% MPS')}</small>
          {s.needs.map((r) => <strong key={r.subj} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{r.subj}</span><span>{f2(r.avg.mps)}%</span></strong>)}
        </div>
      </div>
    </aside>
  )
}

export function MatrixView({ m, tr }) {
  const s = summary(m)
  if (!m.rows.length) return <p className="muted">{tr('No sheets for this period.')}</p>
  const stats = ['CASES', 'HPS', 'HSO', 'LSO', 'MEAN', 'MPS']
  return (
    <>
      <div className="table-wrap">
        <table className="table cs-t">
          <thead>
            <tr><th rowSpan={2}>{tr('Subject')}</th>{m.grades.map((g) => <th key={g} colSpan={6} className="cs-g">{tr('Grade')} {g}</th>)}</tr>
            <tr>{m.grades.flatMap((g) => stats.map((x, i) => <th key={g + x} className={i === 0 ? 'cs-g' : ''}>{x}</th>))}</tr>
          </thead>
          <tbody>
            {m.rows.map((r) => (
              <tr key={r.subj}>
                <td>{r.subj}</td>
                {m.grades.flatMap((g) => {
                  const c = r.cells[g]
                  if (!c) return stats.map((x, i) => <td key={g + x} className={i === 0 ? 'cs-g' : ''}>{dash}</td>)
                  return [c.cases, c.hps ?? '–', c.hso ?? '–', c.lso ?? '–', c.mean === null ? '–' : f2(c.mean), c.mps === null ? '–' : f2(c.mps)].map((x, i) => <td key={g + i} title={c.src.join('\n')} className={`${i === 0 ? 'cs-g' : ''}${i === 5 ? ' cs-mps' : ''}`}>{x}</td>)
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cs-layout">
        <div>
          <div className="table-wrap">
            <table className="table cs-t">
              <thead>
                <tr><th rowSpan={2}>{tr('Subject')}</th><th colSpan={2} className="cs-g">{tr('Average')}</th><th colSpan={m.grades.length} className="cs-g">{tr('MPS by grade level')}</th><th rowSpan={2} className="cs-g">{tr('Average MPS')}</th></tr>
                <tr><th className="cs-g">CASES</th><th>MEAN</th>{m.grades.map((g, i) => <th key={g} className={i === 0 ? 'cs-g' : ''}>G{g}</th>)}</tr>
              </thead>
              <tbody>
                {m.rows.map((r) => (
                  <tr key={r.subj}>
                    <td>{r.subj}</td>
                    <td className="cs-g">{r.avg ? r.avg.cases : dash}</td><td>{r.avg && r.avg.mean !== null ? f2(r.avg.mean) : dash}</td>
                    {m.grades.map((g, i) => { const c = r.cells[g]; return <td key={g} className={i === 0 ? 'cs-g' : ''} style={{ minWidth: 92 }}>{c && c.mps !== null ? <><span className="cs-val">{c.mps.toFixed(1)}%</span><Meter mps={c.mps} /></> : dash}</td> })}
                    <td className="cs-g cs-mps">{r.avg && r.avg.mps !== null ? <><i className={`cs-dot cs-${bandOf(r.avg.mps).id}`} />{f2(r.avg.mps)}</> : dash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Legend tr={tr} />
        </div>
        {s && <Comparative s={s} m={m} tr={tr} />}
      </div>
    </>
  )
}

export function AnalysisView({ m, tr }) {
  const a = analysis(m)
  if (!a) return <p className="muted">{tr('No sheets for this period.')}</p>
  const total = a.ranked.length, half = Math.ceil(total / 2)
  const order = [...a.ranked.slice(0, half), ...a.ranked.slice(half)]
  return (
    <>
      <div className="cs-banner"><h4>{tr('Analysis')}</h4><p>{a.text}</p></div>
      <h4 className="rs-h">{tr('Learning areas')}</h4>
      <p className="muted" style={{ margin: 0 }}>{tr('MPS per learning area')}</p>
      <div className="cs-stack" role="img" aria-label={a.levels.map((l) => `${l.level} ${l.count}`).join(', ')}>
        {a.levels.map((l) => <i key={l.level} style={{ width: `${(l.count / total) * 100}%`, background: l.count ? undefined : 'none' }} className={`cs-${bandOf(a.ranked.find((r) => r.level === l.level).mps).id}`} title={`${l.level}: ${l.count}`} />)}
      </div>
      <div className="cs-legend" style={{ marginTop: 0 }}>{a.levels.map((l) => <span key={l.level}><b>{l.level}</b> {l.count} {tr('of')} {total}</span>)}</div>
      <ol className="cs-rank">
        {order.map((r, i) => (
          <li key={r.subj}>
            <span className="no">{i + 1}</span>
            <span className="nm">{r.subj}<span>{r.level}</span></span>
            <span className="mp">{f2(r.mps)}</span>
            <Meter mps={r.mps} line />
            <span>{r === a.hi ? <span className="chip">{tr('Highest')}</span> : r === a.lo ? <span className="chip warn">{tr('Lowest')}</span> : null}</span>
          </li>
        ))}
      </ol>
      <Legend tr={tr} line />
      <h4 className="rs-h">{tr('Grade-level comparison')}</h4>
      <p className="muted" style={{ margin: '0 0 8px' }}>{tr('MPS per learning area across grade levels')}{a.gradeLine ? ` · ${a.gradeLine}` : ''}</p>
      <div className="table-wrap">
        <table className="table cs-t">
          <thead><tr><th>{tr('Learning area')}</th>{a.grades.map((g) => <th key={g}>{tr('Grade')} {g}</th>)}<th>SD</th></tr></thead>
          <tbody>
            {a.compare.map((r) => (
              <tr key={r.subj}>
                <td>{r.subj}</td>
                {a.grades.map((g) => <td key={g} style={{ minWidth: 100 }}>{r.mps[g] !== null ? <><span className="cs-val">{f2(r.mps[g])}</span><Meter mps={r.mps[g]} /></> : dash}</td>)}
                <td>{r.sd === null ? '–' : f2(r.sd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
