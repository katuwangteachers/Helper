import { useMemo, useRef, useState } from 'react'
import { Icon } from './Icons.jsx'
import IconBtn from './IconBtn.jsx'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { monthLabel } from '../lib/attendance.js'
import { planAttendanceImport, readAttendanceFile } from '../lib/attendanceXlsx.js'
import './importDialog.css'
import './recordImport.css'

const plain = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')

// Import an attendance file (the Excel file of "Download (Excel .xlsx)") into the open class and month.
// Learners are matched by name; nothing is saved until "Import" is pressed. The file's marks replace the saved marks of that month.
export default function AttendanceImportDialog({ classText, month, learners, current, outside, lock, initial, onApply, onSwitch, onClose }) {
  const tr = useT()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const [file, setFile] = useState(initial || null) // { name, sheets }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const ref = useRef(null)

  const load = async (list) => {
    const f = [...(list || [])].filter(Boolean)[0]
    if (!f) return
    setErr('')
    if (f.size > 8 * 1024 * 1024) return setErr('That file is too big.')
    try { setFile(await readAttendanceFile({ name: f.name, buffer: await f.arrayBuffer() })) } catch (e) { setErr(e.message || 'Could not read that file.') }
  }
  const onFile = (e) => { const f = [...(e.target.files || [])]; e.target.value = ''; load(f) }
  const drop = (e) => { e.preventDefault(); setOver(false); load([...(e.dataTransfer.files || [])]) }

  // the sheet of the open month when the file has several, otherwise the first one
  const sheet = file ? file.sheets.find((s) => s.month === month) || file.sheets[0] : null
  const sheetMonth = sheet?.month || month // a file that does not say its month is taken as the open month
  const wrongMonth = !!sheet && sheetMonth !== month
  const plan = useMemo(() => (sheet && !wrongMonth ? planAttendanceImport({ sheet, month, learners, current, outside, lock }) : null), [sheet, wrongMonth, month, learners, current, outside, lock])
  const otherClass = !!sheet?.classText && plain(sheet.classText) !== plain(classText)

  const go = async () => {
    setBusy(true)
    try { await onApply(plan) } finally { setBusy(false) }
  }

  return (
    <Modal title={tr('Import attendance')} onClose={onClose} wide className="ri-modal">
      <div className={`drop ri-drop ${over ? 'over' : ''} ${file ? 'compact' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <input ref={ref} type="file" hidden onChange={onFile} accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
        <span className="ri-drop-ico" aria-hidden="true"><Icon name="upload" size={file ? 18 : 24} /></span>
        <div className="ri-drop-text">
          <p className="drop-main">
            {file ? tr('Choose another file, or drop it here:') : tr('Drop the file here, or')}{' '}
            <button type="button" className="linklike" onClick={() => ref.current?.click()}>{file ? tr('Choose file') : tr('choose a file')}</button>.
          </p>
          {!file && <p className="muted drop-hint">{tr('An attendance file (Excel .xlsx) from Download. The A and L marks and the no-class days of the month are read; the counts and the summary are computed again by Katuwang.')}</p>}
        </div>
      </div>
      {err && <p className="ri-callout bad" role="alert">{tr(err)}</p>}

      {file && sheet && (
        <>
          <div className="ri-file" role="status">
            <div className="ri-file-main">
              <strong className="ri-file-name">{file.name}</strong>
              <div className="chips ri-chips">
                {sheet.month && <span className="chip">{monthLabel(sheet.month)}</span>}
                {sheet.classText && <span className="chip">{sheet.classText}</span>}
              </div>
            </div>
            <IconBtn sm icon="trash" variant="danger" label={tr('Remove')} onClick={() => { setFile(null); setErr('') }} />
          </div>
          <p className="ri-into"><span className="ri-into-k">{tr('Into')}</span> {fmt('{c} · {m}', { c: classText, m: monthLabel(month) })}</p>

          {wrongMonth && (
            <p className="ri-callout warn" role="alert">
              {fmt('This file is for {f}, but {o} is open.', { f: monthLabel(sheetMonth), o: monthLabel(month) })}{' '}
              <button type="button" className="linklike" onClick={() => onSwitch(sheetMonth, file)}>{fmt('Go to {m}', { m: monthLabel(sheetMonth) })}</button>
            </p>
          )}
          {!wrongMonth && otherClass && <p className="ri-callout warn" role="alert">{fmt('This file is for {f}, but {o} is open. The learners may not match.', { f: sheet.classText, o: classText })}</p>}

          {plan && (
            <>
              <div className="chips ri-chips">
                <span className={`chip ${plan.matched < sheet.learners.length ? 'dim' : ''}`}><b>{plan.matched}</b> {fmt('of {b} learners', { b: sheet.learners.length })}</span>
                <span className="chip"><b>{plan.stat.absent}</b> {tr('absent')}</span>
                <span className="chip"><b>{plan.stat.late}</b> {tr('late')}</span>
                <span className="chip"><b>{plan.noClass}</b> {tr('no-class days')}</span>
              </div>
              {plan.changes === 0
                ? <p className="muted ri-note">{tr('Nothing would change: this month already matches the file.')}</p>
                : <p className="ri-callout warn">{fmt('{a} mark(s) added, {c} changed, {r} removed; {d} no-class day(s) changed.', { a: plan.stat.add, c: plan.stat.change, r: plan.stat.clear, d: plan.offs.length })}</p>}
              {plan.skipped > 0 && <p className="muted ri-note">{fmt('{n} day column(s) were not used (not a school day of this month, or outside the school year).', { n: plan.skipped })}</p>}
              {plan.unmatched.length > 0 && (
                <details className="ri-miss">
                  <summary className="ri-callout warn">{fmt('{n} learner(s) in the file are not in this class. Their marks are not imported.', { n: plan.unmatched.length })}</summary>
                  <p className="muted ri-note">{plan.unmatched.join('; ')}</p>
                  <p className="muted ri-note">{tr('Add them in Classes (or fix the spelling there), then import again. Names are matched as last name, first name and middle name.')}</p>
                </details>
              )}
              {learners.length > plan.matched && <p className="muted ri-note">{fmt('{n} learner(s) of this class have no row in the file. Their marks stay as they are.', { n: learners.length - plan.matched })}</p>}
            </>
          )}
        </>
      )}

      <div className="modal-foot">
        <button type="button" className="btn secondary" onClick={onClose}>{tr('Cancel')}</button>
        <button type="button" className="btn" disabled={!plan || plan.changes === 0 || busy} onClick={go}>
          {plan && plan.changes ? fmt('Import {n} change(s)', { n: plan.changes }) : tr('Import')}
        </button>
      </div>
    </Modal>
  )
}
