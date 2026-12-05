import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import { formatWhen } from '../lib/backup.js'
import { formatWait } from '../lib/auth.js'
import { BackupError, restoreBackupFile, yearRows, totalsOf, isOldFormat, oldNotes } from '../lib/backupZip.js'
import './yearsUi.css'
import './authScreens.css'

// Restore (accounts A9c): what is inside the file (from /api/backup/inspect), the sign-in password, then the restore.
// The server checks the password with the same lockout as the Account page, takes a safety copy first, and keeps this computer's sign-in.
export default function RestoreDialog({ file, info, hasData, onBackupFirst, onClose, onDone }) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const [done, setDone] = useState(null)
  const rows = yearRows(info)
  const totals = totalsOf(info)
  const old = isOldFormat(info)
  const notes = oldNotes(info)

  useEffect(() => {
    if (wait <= 0) return undefined
    const id = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000)
    return () => clearInterval(id)
  }, [wait > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (e) => {
    e?.preventDefault()
    if (busy || wait > 0) return
    if (!password) { setError(t('Type your password.')); return }
    setBusy(true); setError('')
    try {
      const out = await restoreBackupFile(file, password)
      setPassword('')
      setDone(out)
    } catch (err) {
      setPassword('')
      if (err instanceof BackupError) { setError(t(err.message)); if (err.retryAfter) setWait(err.retryAfter) } else setError(t('Something went wrong.'))
    }
    setBusy(false)
  }

  if (done) {
    return (
      <Modal title={t('Backup restored')} onClose={onDone}>
        <div className="year-form">
          <div className="year-note">{t('Your data was replaced by the backup. A safety copy of what was here before was kept in the backups folder.')}</div>
          {done.safetyCopy && <p className="muted">{t('Safety copy')}: <b>{done.safetyCopy}</b></p>}
          <div className="year-actions"><button type="button" className="btn" onClick={onDone}>{t('Reload Katuwang')}</button></div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={t('Restore this backup?')} onClose={busy ? () => {} : onClose} wide>
      <form className="year-form" onSubmit={run}>
        <p><strong>{file.name}</strong></p>
        <p className="muted">
          {info.createdAt ? `${t('Saved')} ${formatWhen(info.createdAt)}. ` : ''}
          {info.school ? `${info.school}${info.schoolId ? ` (${info.schoolId})` : ''}.` : t('No school name in this backup.')}
        </p>
        {old && <div className="year-note" role="note">{t('This is an old-style backup. Katuwang will build a database for each school year from it. Anything it had to fix or leave out is listed below.')}</div>}
        {rows.length > 0 ? (
          <div className="table-wrap short">
            <table className="move-table">
              <thead><tr><th>{t('School year')}</th><th>{t('Classes')}</th><th>{t('Learners')}</th><th>{t('Tests')}</th></tr></thead>
              <tbody>
                {rows.map((y) => (
                  <tr key={y.label}><td>{y.label}{y.archived ? ` (${t('Read only')})` : ''}</td><td>{y.classes}</td><td>{y.learners}</td><td>{y.tests}</td></tr>
                ))}
                {rows.length > 1 && <tr><td><b>{t('Total')}</b></td><td><b>{totals.classes}</b></td><td><b>{totals.learners}</b></td><td><b>{totals.tests}</b></td></tr>}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">{t('This backup has no school years.')}</p>}
        {old && notes.shown.length > 0 && (
          <>
            <p><b>{t('Things Katuwang fixed or left out')}</b></p>
            <ul className="move-problems">{notes.shown.map((p, i) => <li key={i}>{p}</li>)}</ul>
            {notes.more > 0 && <p className="muted">{t('And more not listed:')} {notes.more}</p>}
          </>
        )}
        <div className="year-note error" role="note">
          {hasData
            ? t('Everything now on this computer (school, all school years and settings) will be replaced by this file. Your sign-in stays the same. A safety copy is saved first.')
            : t('Everything in this file will be loaded. Your sign-in stays the same.')}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="rs-pw">{t('Your password')}</label>
          <div className="pw-wrap">
            <input id="rs-pw" type={shown ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={300} spellCheck={false} />
            <button type="button" className="icon-btn pw-eye" onClick={() => setShown((s) => !s)} aria-pressed={shown}
                    aria-label={shown ? t('Hide password') : t('Show password')} title={shown ? t('Hide password') : t('Show password')}>
              <Icon name="eye" size={18} />
            </button>
          </div>
        </div>
        {wait > 0 && <div className="year-note error" role="status">{t('Too many wrong tries. Try again in {time}.').split('{time}').join(formatWait(wait))}</div>}
        {error && <div className="year-note error" role="alert">{error}</div>}
        <div className="year-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          {hasData && <button type="button" className="btn secondary" onClick={onBackupFirst} disabled={busy}>{t('Back up first')}</button>}
          <button type="submit" className="btn danger" disabled={busy || wait > 0 || !password}>{busy ? t('Restoring...') : t('Restore')}</button>
        </div>
      </form>
    </Modal>
  )
}
