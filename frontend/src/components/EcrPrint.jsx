import sealImg from '../images/deped_seal.png'
import logoImg from '../images/deped_logo.png'
import { summaryRows, gridWidths } from '../lib/ecrSheet.js'
import './ecrPrint.css'

// The printed class record, drawn like the DepEd ECR2026 class record: seal and DepEd logo, boxed school fields,
// the term / grade and section / teacher / subject row, the coloured grid, then the summary and the signature lines.
// meta = { level, term, classText, subject, teacher, year } (see printMeta in lib/ecrSheet.js).
const DOTS = { advancing: '#10b981', benchmarking: '#3b82f6', connecting: '#f59e0b', developing: '#f97316', emerging: '#ef4444' }
const CALC = new Set(['Total', 'PS', 'WS'])
const shortRegion = (r = '') => String(r).replace(/\s*\(.*\)\s*$/, '').replace(/^region\s+/i, '').trim()
const avg = (v) => (typeof v === 'number' ? v.toFixed(2) : '')

// The numeric term sheet has three heading rows (groups, numbers, highest possible scores). The ECR2026 look puts
// "LEARNER'S NAME" over the No. and name columns together, so that one is rebuilt; every other sheet keeps its single row.
export function headModel(head) {
  const tall = head.length === 3 && head[0][0]?.t === 'No.' && head[0][0].rs === 3
  if (!tall) {
    const kinds = head[0].map((h, i) => (i === 0 || i === 1 ? 'navy' : 'plain'))
    return { rows: head.map((r) => r.map((h, i) => ({ ...h, cls: kinds[i] }))), tall: false }
  }
  const [top, mid, hps] = head
  return {
    tall: true,
    rows: [
      [{ t: "LEARNER'S NAME", sub: '(Last Name, First Name, Middle Name)', cs: 2, rs: 2, cls: 'navy' }, ...top.slice(2).map((h) => ({ ...h, cls: h.rs ? 'plain' : 'grp' }))],
      mid.map((h) => ({ ...h, cls: CALC.has(h.t) ? 'calc' : 'num' })),
      [{ t: 'Highest Possible Scores', cs: 2, cls: 'hpl' }, ...hps.slice(1).map((h) => ({ ...h, cls: 'hps' }))],
    ],
  }
}

// What each column of the body is: no, name, text (left) or bold (grades) or plain.
export function columnKinds(head, width) {
  const kinds = Array(width).fill('')
  kinds[0] = 'rn'; kinds[1] = 'nm'
  if (head.length === 3 && head[0][0]?.t === 'No.' && head[0][0].rs === 3) {
    const mid = head[1]
    mid.forEach((h, i) => { if (h.t === 'Total') kinds[2 + i] = 'b' })
    for (let c = 2 + mid.length; c < width; c++) kinds[c] = c === width - 1 ? 'tx' : 'b'
    return kinds
  }
  head[0].forEach((h, c) => {
    if (c < 2) return
    if (/descriptor|remarks/i.test(h.t)) kinds[c] = 'tx'
    else if (/grade|rating/i.test(h.t)) kinds[c] = 'b'
  })
  return kinds
}

export default function EcrPrint({ school, table, meta }) {
  const { rows: head } = headModel(table.head)
  const width = table.widths.length
  const kinds = columnKinds(table.head, width)
  const sum = table.summary
  const cols = gridWidths(table.head, width)
  const total = (sum.counts || []).length
  return (
    <div className="ecr-doc">
      <div className="ecr-top">
        <div className="ecr-seal"><img src={sealImg} alt="" /></div>
        <div className="ecr-mid">
          <div className="ecr-title">{meta.level} Class Record</div>
          <div className="ecr-pursuant">(Pursuant to DepEd Order 15 series of 2026)</div>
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
          <td>{meta.term}</td>
          <td><b>GRADE &amp; SECTION:</b> {meta.classText}</td>
          <td><b>TEACHER:</b> {meta.teacher || ''}</td>
          <td><b>SUBJECT:</b> {meta.subject}</td>
        </tr></tbody>
      </table>

      <table className="ecr-grid" style={cols ? { tableLayout: 'fixed' } : undefined}>
        {cols && <colgroup>{cols.map((c, i) => <col key={i} style={c.mm ? { width: `${c.mm}mm` } : undefined} />)}</colgroup>}
        <thead>
          {head.map((row, i) => (
            <tr key={i}>{row.map((h, c) => (
              <th key={c} className={h.cls} colSpan={h.cs} rowSpan={h.rs}>{h.t}{h.sub && <small>{h.sub}</small>}</th>
            ))}</tr>
          ))}
        </thead>
        <tbody>
          {table.body.map((r, i) => (r.band
            ? <tr key={i} className="ecr-band"><td colSpan={r.width}>{r.band}</td></tr>
            : <tr key={i}>{r.cells.map((v, c) => <td key={c} className={kinds[c]}>{v}</td>)}</tr>))}
        </tbody>
      </table>

      <div className="ecr-foot" data-keep="prev">
        <div className="ecr-sumbox">
          <div className="ecr-sumhead">{sum.average ? 'RANGE OF GRADES' : 'SUMMARY OF LEVELS'}</div>
          <table className="ecr-sum">
            <tbody>
              {summaryRows(sum).slice(0, total + 1).map((r, i) => (i === 0
                ? <tr key={i}>{r.map((v, c) => <th key={c}>{v}</th>)}</tr>
                : <tr key={i}>{r.map((v, c) => (
                  <td key={c} className={c === 0 ? 'lab' : ''}>
                    {c === 0 && DOTS[String(v).toLowerCase()] && <i style={{ background: DOTS[String(v).toLowerCase()] }} />}{v}
                  </td>))}</tr>))}
            </tbody>
          </table>
          {sum.average && (
            <div className="ecr-avg">
              <div className="ecr-avg-h">AVERAGE GRADE</div>
              <div className="ecr-avg-row">
                <div><small>MALE</small><b>{avg(sum.average[0])}</b></div>
                <div><small>FEMALE</small><b>{avg(sum.average[1])}</b></div>
                <div className="all"><small>OVERALL</small><b>{avg(sum.average[2])}</b></div>
              </div>
            </div>
          )}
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
