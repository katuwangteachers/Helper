import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Letterhead } from './ReportSheets.jsx'
import LicenseeLine from './LicenseeLine.jsx'
import { useTier } from './TierContext.jsx'
import { docXlsx } from '../lib/reportDoc.js'
import { paperOf } from '../lib/sheet.js'
import { getMeta } from '../db/db.js'
import { useT } from './LangContext.jsx'
import '../pages/resultsPage.css'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const cell = (v) => (v === null || v === undefined ? '' : v)

// A report document (see lib/reportDoc.js) as printed pages.
export function ReportDoc({ school, doc }) {
  return (
    <div className="rep-class rep-doc">
      <Letterhead school={school} />
      <h2 className="rep-title">{doc.title}</h2>
      <p className="rep-sub">{(doc.lines || []).filter(Boolean).map((l, i) => <span key={i}>{i > 0 && <br />}{i === 0 ? <b>{l}</b> : l}</span>)}</p>
      {doc.sections.map((s, i) => (
        <div key={i} className="rep-section">
          {s.heading && <h4 className="rep-h">{s.heading}</h4>}
          <table className="rep-table">
            {s.head?.length > 0 && <thead><tr>{s.head.map((h, c) => <th key={c}>{h}</th>)}</tr></thead>}
            <tbody>{s.rows.map((r, ri) => <tr key={ri}>{r.map((v, c) => <td key={c}>{cell(v)}</td>)}</tr>)}</tbody>
          </table>
          {s.note && <p className="rep-note">{s.note}</p>}
        </div>
      ))}
      {doc.note && <p className="rep-note">{doc.note}</p>}
      <div className="rep-sign"><div><i /><b>{school.teacherName || ' '}</b><span>{school.designation || 'Teacher'}</span></div></div>
      <LicenseeLine />
    </div>
  )
}

// "Print" and "Download (Excel)" buttons for any report document. `doc` may be null (buttons are off).
export default function ReportButtons({ school, doc, fileName }) {
  const t = useT()
  const licensee = useTier().st?.licensee?.name || ''
  const [job, setJob] = useState(false)
  const [paperId, setPaperId] = useState('a4')
  useEffect(() => { getMeta('reportPaper').then((v) => { if (v) setPaperId(String(v)) }).catch(() => {}) }, [])
  useEffect(() => {
    if (!job) return undefined
    const done = () => setJob(false)
    window.addEventListener('afterprint', done)
    const id = setTimeout(() => { try { window.print() } catch { /* ignore */ } setJob(false) }, 150)
    return () => { clearTimeout(id); window.removeEventListener('afterprint', done) }
  }, [job])

  const paper = paperOf(paperId)
  const [w, h] = doc?.landscape ? [paper.h, paper.w] : [paper.w, paper.h]
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([docXlsx(doc, licensee)], { type: XLSX_TYPE }))
    a.download = `${fileName}.xlsx`
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  return (
    <>
      <button type="button" className="btn" disabled={!doc} onClick={() => setJob(true)}>{t('Print')}</button>
      <button type="button" className="btn secondary" disabled={!doc} onClick={download}>{t('Download')}</button>
      {job && doc && createPortal(
        <div className="rep-print">
          <style>{`@page { size: ${w}mm ${h}mm; margin: 12mm; }`}</style>
          <ReportDoc school={school} doc={doc} />
        </div>,
        document.body,
      )}
    </>
  )
}
