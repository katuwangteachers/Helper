import { useEffect, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { eraseAll, YearError } from '../lib/years.js'
import { ERASE_WORD, canErase } from '../lib/legal.js'
import './yearsUi.css'

// comply C4 (item 20): erase everything the teacher entered, on this computer. Offers a backup first, asks for the password and the word ERASE.
// The server checks both; this screen only keeps the button grey until they are typed. After it succeeds the page reloads (a new empty year is made).
export default function EraseDialog({ onBackupFirst, onClose }) {
  const t = useT()
  const [password, setPassword] = useState('')
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const first = useRef(null)
  useEffect(() => { first.current?.focus() }, [])
  const ok = canErase(password, word) && !busy
  const submit = async () => {
    if (!ok) return
    setBusy(true); setError('')
    try { setDone(await eraseAll(password, word.trim())) } catch (e) {
      setError(e instanceof YearError ? t(e.message) : t('Something went wrong.'))
      setBusy(false)
    }
  }
  if (done) {
    return (
      <Modal title={t('All data erased')} onClose={() => window.location.reload()}>
        <div className="year-form">
          <p role="status">{t('Everything you entered was erased from this computer.')}</p>
          {done.left?.length > 0 && <div className="year-note error" role="alert">{t('These files could not be deleted. Close other programs that use them, then delete them by hand:')} {done.left.join(', ')}</div>}
          <div className="year-actions"><button type="button" className="btn" onClick={() => window.location.reload()}>{t('Start again')}</button></div>
        </div>
      </Modal>
    )
  }
  return (
    <Modal title={t('Erase all data on this device')} onClose={busy ? () => {} : onClose}>
      <div className="year-form">
        <p><strong>{t('This cannot be undone.')}</strong> {t('It erases every school year with its classes, learners, tests, answer sheets and class records, the school profile and logo, your saved settings, and the backup copies Katuwang made in its own folder.')}</p>
        <p className="muted">{t('It keeps your sign-in account, your license, the language and your Terms and Privacy answer. Backup files you saved yourself are not touched. Deleted files are not overwritten: a file-recovery tool may still find parts of them until the disk reuses the space.')}</p>
        {onBackupFirst && (
          <div className="year-note">
            <p style={{ margin: '0 0 8px' }}>{t('Want to keep a copy? Make a backup first and store the file somewhere safe. Anyone who has it and your password can read it.')}</p>
            <button type="button" className="btn secondary" onClick={onBackupFirst} disabled={busy}>{t('Make a backup first')}</button>
          </div>
        )}
        <label className="field"><span className="field-label">{t('Your password')}</span>
          <input ref={first} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" maxLength={300} />
        </label>
        <label className="field"><span className="field-label">{t('Type {word} to confirm').replace('{word}', ERASE_WORD)}</span>
          <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" maxLength={10} placeholder={ERASE_WORD} />
        </label>
        {error && <div className="year-note error" role="alert">{error}</div>}
        <div className="year-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          <button type="button" className="btn danger" onClick={submit} disabled={!ok}>{t('Erase everything')}</button>
        </div>
      </div>
    </Modal>
  )
}
