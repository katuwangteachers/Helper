import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { deleteYear, YearError } from '../lib/years.js'
import './yearsUi.css'

// Deletes the CURRENT school year's database. The teacher types the label as shown; the server takes a backup copy first and refuses a wrong label.
export default function YearDeleteDialog({ year, onDone, onClose }) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const match = typed.trim() === year.label
  const submit = async () => {
    if (!match || busy) return
    setBusy(true); setError('')
    try { await onDone(await deleteYear(year.id, typed.trim())) } catch (e) {
      setError(e instanceof YearError ? t(e.message) : t('Something went wrong.'))
      setBusy(false)
    }
  }
  return (
    <Modal title={t('Delete this school year')} onClose={busy ? () => {} : onClose}>
      <div className="year-form">
        <p>{t('Everything in this school year will be deleted from this computer: classes, learners, tests, answer sheets and class records. A backup copy is kept in the backups folder first.')}</p>
        <label className="field">
          <span className="field-label">{t('Type the school year to confirm')}: <b>{year.label}</b></span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" inputMode="numeric" maxLength={9} placeholder={year.label} />
        </label>
        {error && <div className="year-note error" role="alert">{error}</div>}
        <div className="year-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          <button type="button" className="btn danger" onClick={submit} disabled={!match || busy}>{t('Delete school year')}</button>
        </div>
      </div>
    </Modal>
  )
}
