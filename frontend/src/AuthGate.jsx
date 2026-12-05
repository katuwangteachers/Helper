import { flushSync } from 'react-dom'
import { swapTheme, originOf } from './lib/themeSwap.js'
import { useCallback, useEffect, useState } from 'react'
import { Workspace } from './App.jsx'
import { LangProvider } from './components/LangContext.jsx'
import LicenseScreen from './components/LicenseScreen.jsx'
import { licenseStatus, needsCode } from './lib/license.js'
import { LoginScreen, SetupScreen, RecoveryCodeScreen, CheckingScreen, fmt } from './components/AuthScreens.jsx'
import { cleanLang, makeT } from './lib/lang.js'
import { authMe, authLogout, readPref, writePref, idleAction, SIGNED_OUT_EVENT } from './lib/auth.js'

const DEFAULT_IDLE_MINUTES = 30

const startTheme = () => readPref('theme') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

// Accounts A3: nothing of the app is drawn until the server says we are signed in (the server refuses the data anyway, A2).
//   checking -> out (sign in) -> setup (first time or after a reset) -> code (recovery code, once) -> in (the app)
export default function AuthGate() {
  const [lang, setLangState] = useState(() => cleanLang(readPref('lang')))
  const [theme, setTheme] = useState(startTheme)
  const [auth, setAuth] = useState({ status: 'checking' })
  const [lic, setLic] = useState({ step: 'checking' }) // after sign-in: checking -> ask (first-run activation) -> done

  const setLang = useCallback((v) => { const next = cleanLang(v); setLangState(next); writePref('lang', next) }, [])
  const toggleTheme = (e) => { const next = theme === 'dark' ? 'light' : 'dark'; swapTheme(next, () => { writePref('theme', next); setTheme(next) }, originOf(e), flushSync) }

  useEffect(() => {
    if (auth.status !== 'in' || lic.step !== 'done') document.documentElement.dataset.theme = theme
  }, [theme, auth.status, lic.step])
  useEffect(() => { document.documentElement.lang = lang === 'fil' ? 'fil' : 'en' }, [lang])

  // Back to the sign-in screen. The app may have changed language or theme: read them again.
  const toOut = useCallback((notice = '') => {
    setLangState(cleanLang(readPref('lang')))
    setTheme(startTheme())
    setLic({ step: 'checking' })
    setAuth({ status: 'out', notice })
  }, [])

  const check = useCallback(async () => {
    setAuth({ status: 'checking' })
    try {
      const me = await authMe()
      if (!me.signedIn) setAuth({ status: 'out', notice: '' })
      else setAuth(me.mustChange ? { status: 'setup', account: me } : { status: 'in', account: me })
    } catch (e) { setAuth({ status: 'checking', error: e.message }) }
  }, [])
  useEffect(() => { check() }, [check])

  const signedIn = (res) => {
    if (res.recoveryCode) setAuth({ status: 'code', account: res, code: res.recoveryCode, next: res })
    else setAuth(res.mustChange ? { status: 'setup', account: res } : { status: 'in', account: res })
  }

  const logout = useCallback(async () => {
    try { await authLogout() } catch { /* already signed out */ }
    toOut('')
  }, [toOut])

  const status = auth.status
  // Plan "license" S5: once per sign-in, ask for a code when the build enforces licenses and there is none that works. A failed read never blocks.
  useEffect(() => {
    if (status !== 'in' || lic.step !== 'checking') return undefined
    let alive = true
    licenseStatus().then((st) => { if (alive) setLic(needsCode(st) ? { step: 'ask', st } : { step: 'done' }) }).catch(() => { if (alive) setLic({ step: 'done' }) })
    return () => { alive = false }
  }, [status, lic.step])
  const idleMinutes = auth.account?.idleMinutes || DEFAULT_IDLE_MINUTES

  // The server ended the session (idle, 12 hours, or signed in on another window).
  useEffect(() => {
    if (status !== 'in') return undefined
    const gone = () => toOut(makeT(cleanLang(readPref('lang')))('Your session ended. Sign in again.'))
    window.addEventListener(SIGNED_OUT_EVENT, gone)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, gone)
  }, [status, toOut])

  // Idle lock: no mouse, key or touch for `idleMinutes` signs out. While someone is working, a light call each minute keeps the session alive.
  useEffect(() => {
    if (status !== 'in') return undefined
    let last = Date.now(), beat = Date.now(), done = false
    const touch = () => { last = Date.now() }
    const tick = () => {
      if (done) return
      const now = Date.now()
      const action = idleAction({ now, lastUse: last, lastBeat: beat, idleMinutes })
      if (action === 'lock') {
        done = true
        authLogout().catch(() => {})
        const t = makeT(cleanLang(readPref('lang')))
        toOut(fmt(t('You were signed out because Katuwang was not used for {n} minutes.'), { n: idleMinutes }))
      } else if (action === 'beat') {
        beat = now
        authMe().then((me) => { if (!me.signedIn && !done) window.dispatchEvent(new Event(SIGNED_OUT_EVENT)) }).catch(() => {})
      }
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']
    events.forEach((n) => window.addEventListener(n, touch, { passive: true }))
    const id = setInterval(tick, 5000)
    const visible = () => { if (document.visibilityState === 'visible') tick() } // a sleeping tab has not been counting
    document.addEventListener('visibilitychange', visible)
    return () => {
      done = true
      clearInterval(id)
      events.forEach((n) => window.removeEventListener(n, touch))
      document.removeEventListener('visibilitychange', visible)
    }
  }, [status, idleMinutes, toOut])

  if (status === 'in' && lic.step === 'done') return <Workspace account={auth.account} onLogout={logout} />

  const common = { theme, onToggleTheme: toggleTheme }
  let screen
  if (status === 'in') screen = lic.step === 'ask' ? <LicenseScreen license={lic.st} onDone={() => setLic({ step: 'done' })} {...common} /> : <CheckingScreen onRetry={check} {...common} />
  else if (status === 'checking') screen = <CheckingScreen error={auth.error} onRetry={check} {...common} />
  else if (status === 'setup') screen = <SetupScreen account={auth.account} onDone={signedIn} onLogout={logout} {...common} />
  else if (status === 'code') screen = <RecoveryCodeScreen code={auth.code} onContinue={() => setAuth({ status: 'in', account: { ...auth.account, mustChange: false } })} {...common} />
  else screen = <LoginScreen key={auth.notice || 'login'} notice={auth.notice} onSignedIn={signedIn} {...common} />

  return <LangProvider lang={lang} setLang={setLang}>{screen}</LangProvider>
}
