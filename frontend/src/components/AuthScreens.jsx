import { useEffect, useRef, useState } from 'react'
import BrandLockup from './BrandLockup.jsx'
import AuthStage from './AuthStage.jsx'
import WelcomeStrip from './WelcomeStrip.jsx'
import WaitRing from './WaitRing.jsx'
import useCalm from './useCalm.js'
import { UNLOCK_MS, isCalmNow } from '../lib/calm.js'
import { Icon } from './Icons.jsx'
import { useLang } from './LangContext.jsx'
import {
  authLogin, authRecover, authReset, authSetup,
  usernameProblem, passwordProblem, hintProblem, passwordChecks, groupCode, formatWait, MAX_HINT,
} from '../lib/auth.js'
import './authScreens.css'
import './cardToggle.css'

export const fmt = (text, vars) => Object.entries(vars).reduce((a, [k, v]) => a.split(`{${k}}`).join(String(v)), text)

// One frame for every screen shown before the app opens: language and theme on the top right, the card in the middle.
// lively L6: the person can hide the card to see the whole scene (the close icon in its corner, or a click outside it) and bring it back
// with the round bottom "Show sign-in" button. Hiding is looks only: the card stays mounted, so nothing typed is lost; hidden means not focusable.
// lively L4: `shake` (counts wrong tries), `alert` (a message is showing) and `unlocking` only add looks; they change no logic.
export function AuthFrame({ theme, onToggleTheme, children, wide = false, xl = false, shake = 0, alert = false, unlocking = false }) {
  const { lang, setLang, t } = useLang()
  const calm = useCalm()
  const [hidden, setHidden] = useState(false)
  const deck = useRef(null)
  const mounted = useRef(false)
  useEffect(() => { // after showing the card again, put the cursor in the first box (not on first load)
    if (!mounted.current) { mounted.current = true; return }
    if (!hidden) deck.current?.querySelector('input:not([disabled])')?.focus({ preventScroll: true })
  }, [hidden])
  useEffect(() => { // a click or tap outside the card hides it (the language, theme and Calm buttons and the Show button do not count)
    if (hidden) return undefined
    const away = (e) => { if (!(e.target instanceof Element) || !e.target.closest('.auth-deck, .auth-top, .auth-reopen')) setHidden(true) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [hidden])
  return (
    <AuthStage calm={calm.on} unlocking={unlocking}>
      <div className="auth-top">
        <button type="button" className="top-theme top-lang" onClick={() => setLang(lang === 'fil' ? 'en' : 'fil')}
                title={t('Change language')} aria-label={t('Change language')}>
          <Icon name="globe" size={18} />
          <span className="top-theme-txt">{lang === 'fil' ? 'FIL' : 'EN'}</span>
        </button>
        <button type="button" className="top-theme" onClick={onToggleTheme} aria-pressed={theme === 'dark'}
                title={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
                aria-label={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}>
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          <span className="top-theme-txt">{theme === 'dark' ? t('Light mode') : t('Dark mode')}</span>
        </button>
        <button type="button" className="top-theme" onClick={calm.toggle} disabled={calm.reduced} aria-pressed={calm.on}
                title={calm.reduced ? t('Your computer asks for less motion') : calm.chosen ? t('Show the moving scenery') : t('Stop the moving scenery')}
                aria-label={t('Calm')}>
          <Icon name="calm" size={18} />
          <span className="top-theme-txt">{t('Calm')}</span>
        </button>
      </div>
      <main className="auth-main">
        <div ref={deck} className={`auth-deck${wide ? ' wide' : ''}${xl ? ' xl' : ''}`} data-card={hidden ? 'hidden' : 'shown'}>
          <div className={`auth-card${wide ? ' wide' : ''}${xl ? ' xl' : ''}${alert ? ' alert' : ''}`} data-shake={shake ? (shake % 2 ? 'a' : 'b') : undefined}>
            <div className="auth-brand"><BrandLockup variant="compact" size={48} motion="intro" /></div>
            {children}
            <button type="button" className="icon-btn auth-close" onClick={() => setHidden(true)} title={t('Hide sign-in')} aria-label={t('Hide sign-in')}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <WelcomeStrip />
        </div>
      </main>
      <button type="button" className="auth-reopen" data-on={hidden ? 'on' : 'off'} onClick={() => setHidden(false)}>
        <Icon name="lock" size={18} />
        <span>{t('Show sign-in')}</span>
      </button>
    </AuthStage>
  )
}

function Note({ kind = 'error', children }) {
  return <div className={`auth-note ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}

function PasswordField({ id, label, value, onChange, autoComplete, autoFocus = false, help }) {
  const { t } = useLang()
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="pw-wrap">
        <input id={id} type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
               autoComplete={autoComplete} autoFocus={autoFocus} maxLength={300} spellCheck={false} autoCapitalize="off" />
        <button type="button" className="icon-btn pw-eye" onClick={() => setShown((s) => !s)} aria-pressed={shown}
                aria-label={shown ? t('Hide password') : t('Show password')} title={shown ? t('Hide password') : t('Show password')}>
          <Icon name="eye" size={18} />
        </button>
      </div>
      {help && <small className="auth-help">{help}</small>}
    </div>
  )
}

function TextField({ id, label, value, onChange, autoComplete, autoFocus = false, maxLength = 200, help }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete}
             autoFocus={autoFocus} maxLength={maxLength} spellCheck={false} autoCapitalize="off" />
      {help && <small className="auth-help">{help}</small>}
    </div>
  )
}

// A countdown for "too many tries": returns the seconds left and a starter.
function useWait() {
  const [until, setUntil] = useState(0)
  const [total, setTotal] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!until) return undefined
    const id = setInterval(() => { const n = Date.now(); setNow(n); if (n >= until) setUntil(0) }, 500)
    return () => clearInterval(id)
  }, [until])
  const left = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
  return [left, (seconds) => { const n = Date.now(); setNow(n); setTotal(seconds); setUntil(n + seconds * 1000) }, total]
}

export function Checklist({ password, username }) {
  const { t } = useLang()
  if (!password) return null
  return (
    <ul className="auth-checks" aria-label={t('Password rules')}>
      {passwordChecks(password, username).map((c) => (
        <li key={c.id} className={c.ok ? 'ok' : ''}>
          <span className="mk" aria-hidden="true">{c.ok ? <Icon name="tick" size={13} /> : null}</span>
          <span>{t(c.text)}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------------------------------------------------------------- sign in, forgot password, reset on this PC
export function LoginScreen({ onSignedIn, notice, theme, onToggleTheme }) {
  const { t } = useLang()
  const [mode, setMode] = useState('login') // login | recover | reset
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [pw2, setPw2] = useState('')
  const [again, setAgain] = useState('')
  const [hint, setHint] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [error, setError] = useState('')
  const [shownHint, setShownHint] = useState('')
  const [info, setInfo] = useState(notice || '')
  const [busy, setBusy] = useState(false)
  const [left, startWait, waitTotal] = useWait()
  const [shake, setShake] = useState(0)
  const [unlocking, setUnlocking] = useState(false)

  const go = (m) => { setMode(m); setError(''); setShownHint(''); setInfo('') }
  const fail = (e) => {
    setShake((n) => n + 1)
    setError(t(e.message))
    if (e.hint) setShownHint(e.hint)
    if (e.retryAfter) startWait(e.retryAfter)
  }
  const run = async (job) => {
    setBusy(true); setError(''); setShownHint('')
    try { await job() } catch (e) { fail(e) } finally { setBusy(false) }
  }

  const submitLogin = (e) => {
    e.preventDefault()
    if (!username.trim() || !password) { setError(t('Type your username and password.')); return }
    run(async () => {
      const res = await authLogin(username.trim(), password)
      if (!isCalmNow()) { setUnlocking(true); await new Promise((done) => setTimeout(done, UNLOCK_MS)) } // the short unlock; skipped in Calm
      onSignedIn(res)
    })
  }
  const submitRecover = (e) => {
    e.preventDefault()
    const problem = passwordProblem(pw2) || (pw2 !== again ? 'The two passwords are not the same.' : null) || hintProblem(hint, pw2)
    if (problem) { setError(t(problem)); return }
    run(async () => onSignedIn(await authRecover({ recoveryCode: code, password: pw2, passwordAgain: again, hint })))
  }
  const submitReset = (e) => {
    e.preventDefault()
    if (!schoolId.trim() || !schoolName.trim()) { setError(t('Type the School ID and the school name.')); return }
    run(async () => {
      const res = await authReset({ schoolId, schoolName })
      setUsername(res.username || username); setPassword('')
      setMode('login'); setInfo(t('The login was reset. Sign in with the factory login, then choose a new password.'))
    })
  }

  const paused = left > 0
  const feel = { shake, alert: !!error || paused, unlocking }
  const errorBlock = (
    <>
      {error && <Note>{error}</Note>}
      {paused && (
        <div className="auth-wait">
          <WaitRing left={left} total={waitTotal} />
          <Note kind="info">{fmt(t('Too many wrong tries. Try again in {time}.'), { time: formatWait(left) })}</Note>
        </div>
      )}
      {shownHint && <Note kind="info"><b>{t('Your hint:')}</b> {shownHint}</Note>}
    </>
  )

  if (mode === 'recover') {
    return (
      <AuthShell theme={theme} onToggleTheme={onToggleTheme} {...feel}>
        <h1>{t('Forgot your password?')}</h1>
        <p className="auth-lead">{t('Type the recovery code you saved when you first set up Katuwang, then choose a new password.')}</p>
        {errorBlock}
        <form onSubmit={submitRecover} noValidate>
          <TextField id="rc" label={t('Recovery code')} value={code} onChange={(v) => setCode(groupCode(v).slice(0, 19))} autoComplete="off" autoFocus maxLength={30} />
          <PasswordField id="np" label={t('New password')} value={pw2} onChange={setPw2} autoComplete="new-password" />
          <Checklist password={pw2} username="" />
          <PasswordField id="np2" label={t('New password again')} value={again} onChange={setAgain} autoComplete="new-password" />
          <TextField id="nh" label={t('Password hint (optional)')} value={hint} onChange={setHint} maxLength={MAX_HINT}
                     help={t('Shown on the sign-in screen after a wrong try. Do not write the password here.')} />
          <div className="auth-actions">
            <button type="submit" className="btn" disabled={busy || paused}>{t('Set new password')}</button>
            <button type="button" className="btn secondary" onClick={() => go('login')}>{t('Back')}</button>
          </div>
        </form>
        <p className="auth-foot"><button type="button" className="auth-link" onClick={() => go('reset')}>{t('I lost the recovery code too')}</button></p>
      </AuthShell>
    )
  }

  if (mode === 'reset') {
    return (
      <AuthShell theme={theme} onToggleTheme={onToggleTheme} {...feel}>
        <h1>{t('Reset the login on this computer')}</h1>
        <p className="auth-lead">{t('This works only on the computer where Katuwang is installed. Type the School ID and school name saved on the School page. Your data stays. The password goes back to the factory one and you choose a new one.')}</p>
        {errorBlock}
        <form onSubmit={submitReset} noValidate>
          <TextField id="sid" label={t('School ID')} value={schoolId} onChange={setSchoolId} autoComplete="off" autoFocus maxLength={100} />
          <TextField id="sn" label={t('School name')} value={schoolName} onChange={setSchoolName} autoComplete="off" maxLength={200} />
          <div className="auth-actions">
            <button type="submit" className="btn" disabled={busy || paused}>{t('Reset login')}</button>
            <button type="button" className="btn secondary" onClick={() => go('login')}>{t('Back')}</button>
          </div>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell theme={theme} onToggleTheme={onToggleTheme} {...feel}>
      <h1>{t('Sign in')}</h1>
      <p className="auth-lead">{t('Katuwang keeps learner names and LRNs. Sign in to open it.')}</p>
      {info && <Note kind="ok">{info}</Note>}
      {errorBlock}
      <form onSubmit={submitLogin} noValidate>
        <TextField id="un" label={t('Username')} value={username} onChange={setUsername} autoComplete="username" autoFocus maxLength={100} />
        <PasswordField id="pw" label={t('Password')} value={password} onChange={setPassword} autoComplete="current-password" />
        <div className="auth-actions">
          <button type="submit" className="btn" disabled={busy || paused}><Icon name={unlocking ? 'unlock' : 'lock'} size={16} /> {t('Sign in')}</button>
        </div>
      </form>
      <p className="auth-foot">
        <button type="button" className="auth-link" onClick={() => go('recover')}>{t('Forgot password?')}</button>
      </p>
      <p className="auth-first">{t('First time here? The factory login is katuwang and katuwang. You will choose your own right after.')}</p>
    </AuthShell>
  )
}

// The frame comes from the gate (it owns language and theme); screens only ask for it.
function AuthShell({ theme, onToggleTheme, children, wide, shake, alert, unlocking }) {
  return <AuthFrame theme={theme} onToggleTheme={onToggleTheme} wide={wide} shake={shake} alert={alert} unlocking={unlocking}>{children}</AuthFrame>
}

// ---------------------------------------------------------------- first-time setup
export function SetupScreen({ account, onDone, onLogout, theme, onToggleTheme }) {
  const { t } = useLang()
  const nameLocked = !!account?.usernameLocked
  const [username, setUsername] = useState('')
  const [usernameAgain, setUsernameAgain] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [hint, setHint] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const name = nameLocked ? (account?.username || '') : username.trim()

  const submit = async (e) => {
    e.preventDefault()
    const problem = (!nameLocked && (usernameProblem(username) || (usernameAgain.trim() !== username.trim() ? 'Type the username twice. It cannot be changed later.' : null)))
      || passwordProblem(password, name) || (again !== password ? 'The two passwords are not the same.' : null) || hintProblem(hint, password, name)
    if (problem) { setError(t(problem)); return }
    setBusy(true); setError('')
    try {
      const body = { password, passwordAgain: again, hint }
      if (!nameLocked) { body.username = username.trim(); body.usernameAgain = usernameAgain.trim() }
      onDone(await authSetup(body))
    } catch (err) { setError(t(err.message)); setBusy(false) }
  }

  return (
    <AuthFrame theme={theme} onToggleTheme={onToggleTheme} wide>
      <h1>{t('First-time setup')}</h1>
      <p className="auth-lead">{nameLocked
        ? fmt(t('Choose a new password for {name}. The factory password cannot be used any more.'), { name: account.username })
        : t('Choose your own username and password. The factory login stops working after this.')}</p>
      {error && <Note>{error}</Note>}
      <form onSubmit={submit} noValidate>
        {!nameLocked && (
          <>
            <Note kind="warn"><b>{t('Your username cannot be changed later.')}</b> {t('Choose it carefully and type it twice.')}</Note>
            <TextField id="su" label={t('Username')} value={username} onChange={setUsername} autoComplete="username" autoFocus
                       help={t('3 to 40 letters, numbers, dots, dashes or underscores.')} maxLength={40} />
            <TextField id="su2" label={t('Username again')} value={usernameAgain} onChange={setUsernameAgain} autoComplete="off" maxLength={40} />
          </>
        )}
        <PasswordField id="sp" label={t('New password')} value={password} onChange={setPassword} autoComplete="new-password" autoFocus={nameLocked} />
        <Checklist password={password} username={name} />
        <PasswordField id="sp2" label={t('New password again')} value={again} onChange={setAgain} autoComplete="new-password" />
        <TextField id="sh" label={t('Password hint (optional)')} value={hint} onChange={setHint} maxLength={MAX_HINT}
                   help={t('Shown on the sign-in screen after a wrong try. Anyone can read it, so do not write the password or the username here.')} />
        <div className="auth-actions">
          <button type="submit" className="btn" disabled={busy}>{t('Save and continue')}</button>
          <button type="button" className="btn secondary" onClick={onLogout}>{t('Log out')}</button>
        </div>
      </form>
    </AuthFrame>
  )
}

// ---------------------------------------------------------------- the recovery code, shown once
export function RecoveryCode({ code, onContinue, continueLabel }) {
  const { t } = useLang()
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const shown = groupCode(code)

  const copy = async () => {
    try { await navigator.clipboard.writeText(shown); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the code is on screen to write down */ }
  }
  const print = () => {
    document.body.classList.add('print-code')
    const done = () => { document.body.classList.remove('print-code'); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    window.print()
  }

  return (
    <div className="rc">
      <Note kind="warn"><b>{t('This code is shown only once.')}</b> {t('If you forget your password, this code lets you choose a new one. Write it down or print it and keep it safe, away from the computer.')}</Note>
      <div className="rc-code" aria-label={t('Recovery code')}>{shown}</div>
      <div className="rc-tools">
        <button type="button" className="btn secondary" onClick={copy}><Icon name="copy" size={16} /> {copied ? t('Copied') : t('Copy')}</button>
        <button type="button" className="btn secondary" onClick={print}><Icon name="print" size={16} /> {t('Print')}</button>
      </div>
      <label className="rc-confirm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>{t('I saved my recovery code')}</span>
      </label>
      <div className="auth-actions">
        <button type="button" className="btn" disabled={!saved} onClick={onContinue}>{continueLabel || t('Continue')}</button>
      </div>
      <div className="rc-sheet">
        <h2>Katuwang</h2>
        <p>{t('Recovery code')}</p>
        <p className="rc-sheet-code">{shown}</p>
        <p>{t('Keep this paper safe. Anyone who has it and can open Katuwang can choose a new password.')}</p>
      </div>
    </div>
  )
}

export function RecoveryCodeScreen({ code, onContinue, theme, onToggleTheme }) {
  const { t } = useLang()
  return (
    <AuthFrame theme={theme} onToggleTheme={onToggleTheme} wide>
      <h1>{t('Save your recovery code')}</h1>
      <p className="auth-lead">{t('Your password is set. One more thing before you start.')}</p>
      <RecoveryCode code={code} onContinue={onContinue} continueLabel={t('Open Katuwang')} />
    </AuthFrame>
  )
}

export function CheckingScreen({ error, onRetry, theme, onToggleTheme }) {
  const { t } = useLang()
  return (
    <AuthFrame theme={theme} onToggleTheme={onToggleTheme}>
      {error
        ? (<>
            <h1>{t('Cannot open Katuwang')}</h1>
            <Note>{t(error)}</Note>
            <div className="auth-actions"><button type="button" className="btn" onClick={onRetry}>{t('Try again')}</button></div>
          </>)
        : <p className="auth-lead" role="status">{t('Opening Katuwang...')}</p>}
    </AuthFrame>
  )
}
