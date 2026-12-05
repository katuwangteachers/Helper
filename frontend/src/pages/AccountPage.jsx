import { useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import { RecoveryCode, Checklist, fmt } from '../components/AuthScreens.jsx'
import { useLang } from '../components/LangContext.jsx'
import { authPassword, passwordProblem, hintProblem, formatWait, MAX_HINT } from '../lib/auth.js'
import '../components/authScreens.css'

// Account (accounts A3): who is signed in, change the password, log out. The username is shown locked: it is chosen once, at setup.
// Compact: one profile strip (name, session note, Log out) and a two-column password form.
export default function AccountPage({ account, onLogout, onGo }) {
  const { t } = useLang()
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [hint, setHint] = useState('')
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [newCode, setNewCode] = useState('')
  const name = account?.username || ''

  const submit = async (e) => {
    e.preventDefault()
    setWait(0)
    const problem = (!current ? 'Type your current password.' : null) || passwordProblem(password, name)
      || (again !== password ? 'The two passwords are not the same.' : null) || hintProblem(hint, password, name)
    if (problem) { setError(t(problem)); return }
    setBusy(true); setError('')
    try {
      const body = { current, password, passwordAgain: again }
      if (hint.trim()) body.hint = hint
      const res = await authPassword(body)
      setCurrent(''); setPassword(''); setAgain(''); setHint('')
      setNewCode(res.recoveryCode || '')
    } catch (err) {
      setError(t(err.message))
      if (err.retryAfter) setWait(err.retryAfter)
    } finally { setBusy(false) }
  }

  return (
    <section className="page account-page">
      <PageHeader id="account" onGo={onGo} />

      <div className="card acc-profile">
        <span className="acc-avatar" aria-hidden="true"><Icon name="user" size={22} /></span>
        <div className="acc-who">
          <small>{t('Signed in as')}</small>
          <b>{name}</b>
          <span className="auth-help acc-lock"><Icon name="lock" size={12} /> {t('The username cannot be changed.')}</span>
        </div>
        <button type="button" className="btn secondary acc-logout" onClick={onLogout}><Icon name="logout" size={16} /> {t('Log out')}</button>
        <p className="auth-help acc-session">{fmt(t('You are signed out after {n} minutes without use, or after 12 hours.'), { n: account?.idleMinutes || 30 })}</p>
      </div>

      {newCode ? (
        <div className="card">
          <h3><Icon name="lock" size={18} /> {t('Password changed')}</h3>
          <p className="auth-help" style={{ marginBottom: 14 }}>{t('A new password makes a new recovery code. The old one no longer works.')}</p>
          <RecoveryCode code={newCode} onContinue={() => setNewCode('')} continueLabel={t('Done')} />
        </div>
      ) : (
        <div className="card">
          <h3><Icon name="lock" size={18} /> {t('Change password')}</h3>
          {error && <div className="auth-note error" role="alert">{error}</div>}
          {wait > 0 && <div className="auth-note info" role="status">{fmt(t('Too many wrong tries. Try again in {time}.'), { time: formatWait(wait) })}</div>}
          <form onSubmit={submit} noValidate className="acc-form">
            <AccField id="ac-cur" label={t('Current password')} value={current} onChange={setCurrent} autoComplete="current-password" />
            <div className="field">
              <label className="field-label" htmlFor="ac-hint">{t('Password hint (optional)')}</label>
              <input id="ac-hint" type="text" value={hint} onChange={(e) => setHint(e.target.value)} maxLength={MAX_HINT} autoComplete="off" />
            </div>
            <AccField id="ac-new" label={t('New password')} value={password} onChange={setPassword} autoComplete="new-password" />
            <AccField id="ac-new2" label={t('New password again')} value={again} onChange={setAgain} autoComplete="new-password" />
            <div className="acc-full">
              <Checklist password={password} username={name} />
              <small className="auth-help">{t('Leave empty to keep the current hint. Anyone can read it, so do not write the password here.')}</small>
            </div>
            <div className="auth-actions acc-full">
              <button type="submit" className="btn" disabled={busy || wait > 0}>{t('Change password')}</button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}

function AccField({ id, label, value, onChange, autoComplete }) {
  const { t } = useLang()
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="pw-wrap">
        <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} maxLength={300} spellCheck={false} />
        <button type="button" className="icon-btn pw-eye" onClick={() => setShown((s) => !s)} aria-pressed={shown}
                aria-label={shown ? t('Hide password') : t('Show password')} title={shown ? t('Hide password') : t('Show password')}>
          <Icon name="eye" size={18} />
        </button>
      </div>
    </div>
  )
}
