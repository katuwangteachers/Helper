import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { legacyRows, legacyRun, YearError } from '../lib/years.js'
import './yearsUi.css'

// Shown once when the old single database still holds data: the dry-run report, and a button that does the move (backups are taken by the server first).
export default function LegacyMoveDialog({ report, onMoved, onClose, required = false }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const rows = legacyRows(report)
  const problems = report?.problems || []

  const run = async () => {
    setBusy(true); setError('')
    try { const out = await legacyRun(); setDone(out); await onMoved(out) } catch (e) { setError(e instanceof YearError ? t(e.message) : t('Something went wrong.')) }
    setBusy(false)
  }

  if (done) {
    return (
      <Modal title={t('Your records were moved')} onClose={onClose}>
        <div className="year-form">
          <div className="year-note">{t('Your classes, tests and records now have a database for each school year. A backup copy of the old database was kept.')}</div>
          {(done.years || []).length > 0 && <p>{t('School years')}: <b>{done.years.join(', ')}</b></p>}
          <div className="year-actions"><button type="button" className="btn" onClick={onClose}>{t('Close')}</button></div>
        </div>
      </Modal>
    )
  }
  return (
    <Modal title={t('Move your records to school-year databases')} onClose={busy || required ? () => {} : onClose} wide>
      <div className="year-form">
        <p>{t('Katuwang found records saved the old way. Moving them gives each school year its own database. A backup copy is taken first, and nothing is deleted.')}</p>
        {required && <p className="muted">{t('The move is needed before Katuwang can open your classes and tests.')}</p>}
        <table className="move-table">
          <thead><tr><th>{t('Records')}</th><th>{t('Found')}</th><th>{t('Will move')}</th><th>{t('Left out')}</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.key}><td>{t(r.label)}</td><td>{r.found}</td><td>{r.moved}</td><td>{r.skipped}</td></tr>)}
          </tbody>
        </table>
        {(report?.years || []).length > 0 && <p>{t('School years')}: <b>{report.years.join(', ')}</b></p>}
        {problems.length > 0 && (
          <>
            <p><b>{t('Things Katuwang fixed or left out')}</b></p>
            <ul className="move-problems">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
            {report.moreProblems > 0 && <p className="muted">{t('And more not listed:')} {report.moreProblems}</p>}
          </>
        )}
        {error && <div className="year-note error" role="alert">{error}</div>}
        <div className="year-actions">
          {!required && <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>{t('Not now')}</button>}
          <button type="button" className="btn" onClick={run} disabled={busy}>{busy ? t('Moving...') : t('Move my records')}</button>
        </div>
      </div>
    </Modal>
  )
}
