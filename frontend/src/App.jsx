import { flushSync } from 'react-dom'
import { Fragment, Suspense, lazy, useEffect, useState, useCallback, useRef } from 'react'
import Sidebar from './components/Sidebar.jsx'
import { Icon } from './components/Icons.jsx'
import BrandLockup from './components/BrandLockup.jsx'
import TopTitle from './components/TopTitle.jsx'
import LicenseChip from './components/LicenseChip.jsx'
import useLicense from './components/useLicense.js'
import UpdateChip from './components/UpdateChip.jsx'
import useUpdate from './components/useUpdate.js'
import { TierProvider } from './components/TierContext.jsx'
import { DongProvider } from './components/DongContext.jsx'
import DongHost from './components/DongHost.jsx'
import LockedFeature from './components/LockedFeature.jsx'
import { hasFeature } from './lib/tier.js'
import AboutDialog from './components/AboutDialog.jsx'
import LegalDialog from './components/LegalDialog.jsx'
import LegalGate from './components/LegalGate.jsx'
import { LEGAL_KEY, needsAcceptance, makeAccepted } from './lib/legal.js'
import { BRAND } from './brand.js'
import HomePage from './pages/HomePage.jsx'
import StepPage from './pages/StepPage.jsx'
import ConsolidatePage from './pages/ConsolidatePage.jsx'
import YearDialog from './components/YearDialog.jsx'
import YearDeleteDialog from './components/YearDeleteDialog.jsx'
import { ReadOnlyProvider } from './components/ReadOnly.jsx'
import LegacyMoveDialog from './components/LegacyMoveDialog.jsx'
import Skeleton from './components/Skeleton.jsx'
import { listYears, createYear, openYear, legacyPreview, needsLegacyMove, labelProblem, currentYear } from './lib/years.js'
import { readPref, writePref } from './lib/auth.js'
import { swapTheme, originOf } from './lib/themeSwap.js'
import useTabSwap from './components/useTabSwap.js'
import { isPage, isReportTab } from './nav.js'
import { get, put, getMeta, setMeta, setYear } from './db/db.js'
import { LangProvider } from './components/LangContext.jsx'
import { LANG_KEY, cleanLang, makeT } from './lib/lang.js'
import { SCHOOL_ID, defaultSchoolYear, emptySchool, normalizeSchool, cleanSchool, isSchoolComplete } from './lib/school.js'

// Each page loads when first opened, so the app itself starts small. Home and the step pages stay in the main file.
const SchoolPage = lazy(() => import('./pages/SchoolPage.jsx'))
const ClassesPage = lazy(() => import('./pages/ClassesPage.jsx'))
const TestPage = lazy(() => import('./pages/TestPage.jsx'))
const PrintPage = lazy(() => import('./pages/PrintPage.jsx'))
const CheckPage = lazy(() => import('./pages/CheckPage.jsx'))
const RecordPage = lazy(() => import('./pages/RecordPage.jsx'))
const AttendancePage = lazy(() => import('./pages/AttendancePage.jsx'))
const ResultsPage = lazy(() => import('./pages/ResultsPage.jsx'))
const BackupPage = lazy(() => import('./pages/BackupPage.jsx'))
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'))
const ReportsPage = lazy(() => import('./pages/ReportsPage.jsx'))
const SavedResultView = lazy(() => import('./pages/SavedResultView.jsx'))
const AccountPage = lazy(() => import('./pages/AccountPage.jsx'))
const LicensePage = lazy(() => import('./pages/LicensePage.jsx'))
const PickerPage = lazy(() => import('./picker/PickerPage.jsx'))

const validPage = (id) => (isPage(id) ? id : null)
const fromHash = () => validPage(window.location.hash.replace('#', ''))

// The app itself. AuthGate (AuthGate.jsx) shows it only when the server says we are signed in.
export function Workspace({ account, onLogout }) {
  const [page, setPage] = useState(fromHash() || 'home')
  const [theme, setTheme] = useState(
    () => readPref('theme') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  )
  const [collapsed, setCollapsed] = useState(false)
  const [lang, setLangState] = useState(() => cleanLang(readPref('lang')))
  const [navOpen, setNavOpen] = useState(false) // phone drawer
  const [online, setOnline] = useState(navigator.onLine)
  const [ready, setReady] = useState(false)
  const [school, setSchool] = useState(emptySchool())
  const [saveState, setSaveState] = useState('idle')
  const schoolRef = useRef(school)
  const dirty = useRef(false)
  const timer = useRef(null)
  const mainRef = useRef(null)
  useTabSwap()
  const [scrolled, setScrolled] = useState(false)
  const [about, setAbout] = useState(false)
  const [legal, setLegal] = useState(false) // the legal texts pop-up
  const [accept, setAccept] = useState('loading') // loading | need (the first-run Terms and Privacy question) | ok
  const [license, refreshLicense] = useLicense()
  const update = useUpdate()
  const [yearsState, setYearsState] = useState(null) // { years, currentId } from /api/years (accounts A8a)
  const [yearDialog, setYearDialog] = useState(false)
  const [yearDelete, setYearDelete] = useState(null) // the year whose "Delete this school year" pop-up is open
  const [legacy, setLegacy] = useState(null) // the dry-run report, when the old database still holds records
  const [boot, setBoot] = useState('loading') // loading | move (old records must be moved first) | ready | error
  const [bootTry, setBootTry] = useState(0)

  // Load saved theme, menu state, last page and school profile. If storage fails the app still runs.
  useEffect(() => {
    (async () => {
      let merged = null
      try {
        const savedTheme = await getMeta('theme')
        if (savedTheme) setTheme(savedTheme)
        setLangState(cleanLang(await getMeta(LANG_KEY)))
        setCollapsed((await getMeta('sidebar')) === 'collapsed')
        setAccept(needsAcceptance(await getMeta(LEGAL_KEY)) ? 'need' : 'ok')
        const saved = await get('profile', SCHOOL_ID)
        if (saved) {
          merged = normalizeSchool(saved)
          schoolRef.current = merged
          setSchool(merged)
        }
        if (!fromHash()) {
          const savedPage = validPage(await getMeta('step'))
          // First time (no school yet): start on School. Otherwise Home.
          setPage(savedPage || (merged && isSchoolComplete(merged) ? 'home' : 'school'))
        }
      } catch (e) { console.warn('Storage not available', e); setAccept((a) => (a === 'loading' ? 'need' : a)) }
      setReady(true)
    })()
  }, [])

  // The screens read the CURRENT school year's database (accounts A8b), so tell db.js the moment the year changes, before any screen reloads.
  const applyYears = useCallback((state) => { setYear(currentYear(state)); setYearsState(state) }, [])

  // Start-up: the school years, and whether the old single database still has records to move. The records must be moved before the screens
  // open (they read the year databases now). A first start with no year makes the database of the school year in the profile.
  useEffect(() => {
    if (!ready) return undefined
    let alive = true
    ;(async () => {
      try {
        let state = await listYears()
        let report = null
        try { report = await legacyPreview() } catch { /* the old database cannot be read: nothing to move */ }
        if (!alive) return
        if (needsLegacyMove(report)) { applyYears(state); setLegacy(report); setBoot('move'); return }
        if (!state.years.length) {
          const wanted = schoolRef.current.schoolYear
          state = await createYear({ label: labelProblem(wanted) ? defaultSchoolYear() : wanted.trim() })
        }
        if (!alive) return
        applyYears({ years: state.years, currentId: state.currentId })
        setBoot('ready')
      } catch { if (alive) setBoot('error') }
    })()
    return () => { alive = false }
  }, [ready, bootTry, applyYears])

  useEffect(() => { document.documentElement.dataset.theme = theme; writePref('theme', theme) }, [theme]) // also kept on this device for the sign-in screen
  useEffect(() => { document.documentElement.lang = lang === 'fil' ? 'fil' : 'en'; writePref('lang', lang) }, [lang])

  const setLang = useCallback((v) => {
    const next = cleanLang(v)
    setLangState(next)
    setMeta(LANG_KEY, next).catch(() => {})
  }, [])

  // Save the school profile now (also called before leaving the page or the step).
  const saveNow = useCallback(() => {
    clearTimeout(timer.current)
    if (!dirty.current) return Promise.resolve()
    dirty.current = false
    setSaveState('saving')
    return put('profile', cleanSchool(schoolRef.current))
      .then(() => setSaveState('saved'))
      .catch(() => { dirty.current = true; setSaveState('error') })
  }, [])

  const updateSchool = useCallback((patch) => {
    const next = { ...schoolRef.current, ...patch }
    schoolRef.current = next
    setSchool(next)
    dirty.current = true
    setSaveState('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(saveNow, 400)
  }, [saveNow])

  // The year the screens work in is the current school year: the profile's year always follows it.
  const cur = currentYear(yearsState)
  useEffect(() => {
    if (boot === 'ready' && cur && schoolRef.current.schoolYear !== cur.label) updateSchool({ schoolYear: cur.label })
  }, [boot, cur, updateSchool])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      setMeta('sidebar', c ? 'expanded' : 'collapsed').catch(() => {})
      return !c
    })
  }, [])

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    const hash = () => { const s = fromHash(); if (s) setPage(s) }
    const leave = () => { saveNow() }
    const keys = (e) => {
      if (e.key === 'Escape') setNavOpen(false)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleCollapsed() }
    }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    window.addEventListener('hashchange', hash)
    window.addEventListener('pagehide', leave)
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('keydown', keys)
    }
  }, [saveNow, toggleCollapsed])

  const go = useCallback((id) => {
    saveNow()
    setPage(id)
    setNavOpen(false)
    window.location.hash = id
    setMeta('step', id).catch(() => {})
  }, [saveNow])

  // Log out: save the school profile first, then ask the gate to sign out.
  const logoutNow = useCallback(async () => { await saveNow(); onLogout() }, [saveNow, onLogout])

  const toggleTheme = (e) => {
    const next = theme === 'dark' ? 'light' : 'dark'
    swapTheme(next, () => { setTheme(next); setMeta('theme', next).catch(() => {}) }, originOf(e), flushSync)
  }

  // brandtheme S5: the top bar lifts once the page is scrolled; a new page starts at the top state of its scroller
  useEffect(() => { setScrolled((mainRef.current?.scrollTop || 0) > 4) }, [page])
  if (!ready) return null
  const t = makeT(lang)
  const usable = boot === 'ready' && cur && school.schoolYear === cur.label
  const errorCard = (
    <section className="page"><div className="card">
      <h3>{t('Could not open the school years')}</h3>
      <p className="muted">{t('Katuwang could not read its school-year databases. Your records were not changed.')}</p>
      <button type="button" className="btn" onClick={() => { setBoot('loading'); setBootTry((n) => n + 1) }}>{t('Try again')}</button>
    </div></section>
  )
  const noYearCard = (
    <section className="page"><div className="card">
      <h3>{t('No school year')}</h3>
      <p className="muted">{t('Create a school year database to start working.')}</p>
      <button type="button" className="btn" onClick={() => setYearDialog(true)}>{t('Create database')}</button>
    </div></section>
  )
  const schoolDone = isSchoolComplete(school)
  let view
  if (page === 'home') view = <HomePage onGo={go} schoolDone={schoolDone} school={school} license={license} />
  else if (page === 'school') view = <SchoolPage school={school} onChange={updateSchool} saveState={saveState} onGo={go} yearsState={yearsState} onCreateYear={(label) => setYearDialog(label || true)} onOpenYear={(id) => openYear(id).then(applyYears).catch(() => {})} onYearState={applyYears} onDeleteYear={setYearDelete} />
  else if (page === 'class') view = <ClassesPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'test') view = <TestPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'print') view = <PrintPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'check') view = <CheckPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'results') view = <ResultsPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'reports' || isReportTab(page)) view = <ReportsPage tab={page} school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'report-view') view = <ReportsPage tab="report-view" school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'report-builder') view = <ReportsPage tab="report-builder" school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'report-record') view = <RecordPage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'consolidate-results') view = hasFeature(license, 'consolidator') ? <ConsolidatePage school={school} schoolDone={schoolDone} onGo={go} /> : <LockedFeature pageId="consolidate-results" name="Consolidator" onGo={go} />
  else if (page === 'picker' || page === 'picker-groups') view = <PickerPage school={school} onGo={go} mode={page === 'picker-groups' ? 'groups' : 'pick'} />
  else if (page === 'attendance') view = <AttendancePage school={school} schoolDone={schoolDone} onGo={go} />
  else if (page === 'account') view = <AccountPage account={account} onGo={go} />
  else if (page === 'license') view = <LicensePage license={license} onChanged={refreshLicense} onGo={go} />
  else if (page === 'settings') view = <SettingsPage onGo={go} update={update} />
  else if (page === 'db-backup') view = <BackupPage school={school} onGo={go} />
  else view = <StepPage step={page} onGo={go} schoolDone={schoolDone} />

  return (
    <LangProvider lang={lang} setLang={setLang}>
    <TierProvider license={license}>
    <ReadOnlyProvider value={cur?.readOnly}>
    <DongProvider>
    <div className="shell">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); mainRef.current?.focus() }}>{t('Skip to main content')}</a>
      <Sidebar current={page === 'report-view' || page === 'report-builder' ? 'report-saved' : page} onGo={go} collapsed={collapsed} onToggleCollapse={toggleCollapsed}
               open={navOpen} onClose={() => setNavOpen(false)}
               online={online} schoolDone={schoolDone}
               onAbout={() => { setAbout(true); setNavOpen(false) }} onLogout={logoutNow} />
      <div className="content">
        <header className={`topbar${scrolled ? ' scrolled' : ''}`}>
          <button type="button" className="icon-btn menu-btn" onClick={() => setNavOpen(true)} aria-label={t('Open menu')}><Icon name="menu" /></button>
          <button type="button" className="side-brand top-brand" onClick={() => setAbout(true)} aria-label={t('About Katuwang')} title={t('About Katuwang')}><BrandLockup variant="icon" size={28} motion="none" className="kw-still" /></button>
          <TopTitle id={page} onGo={go} />
          <span className="top-spacer" />
          <span className="top-school" title={school.schoolName || ''}>
            <strong>{school.schoolName || BRAND.wordmark}</strong>
            {school.schoolYear && <small>S.Y. {school.schoolYear}</small>}
          </span>
          <UpdateChip update={update} onOpen={() => go('settings')} />
          <LicenseChip license={license} onOpen={() => go('license')} />
          {!online && <span className="chip warn top-offline" title={t('No internet. Everything still works.')}>{t('Offline')}</span>}
          <button type="button" className="top-theme top-lang" onClick={() => setLang(lang === 'fil' ? 'en' : 'fil')}
                  title={t('Change language')} aria-label={t('Change language')}>
            <Icon name="globe" size={18} />
            <span className="top-theme-txt">{lang === 'fil' ? 'FIL' : 'EN'}</span>
          </button>
          <button type="button" className="top-theme" onClick={toggleTheme} aria-pressed={theme === 'dark'}
                  title={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}
                  aria-label={theme === 'dark' ? t('Switch to light mode') : t('Switch to dark mode')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            <span className="top-theme-txt">{theme === 'dark' ? t('Light mode') : t('Dark mode')}</span>
          </button>
        </header>
        <main className="main" id="main" tabIndex={-1} ref={mainRef} onScroll={(e) => { const s = e.currentTarget.scrollTop > 4; if (s !== scrolled) setScrolled(s) }}>{boot === 'error' ? errorCard : usable ? <Fragment key={cur.id}><Suspense fallback={<Skeleton label={t('Loading...')} lines={4} />}><div className="page-swap" key={page === 'picker-groups' ? 'picker' : page}>{view}</div></Suspense></Fragment> : boot === 'ready' && !cur ? noYearCard : null}</main>
      </div>
    </div>
    {about && <AboutDialog license={license} onLegal={() => setLegal(true)} onClose={() => setAbout(false)} />}
    {legal && <LegalDialog onClose={() => setLegal(false)} />}
    {accept === 'need' && <LegalGate onAccept={async () => { try { await setMeta(LEGAL_KEY, makeAccepted()) } catch (e) { console.warn('Acceptance not saved', e) } setAccept('ok') }} onDecline={onLogout} />}
    {yearDelete && <YearDeleteDialog year={yearDelete} onDone={(out) => { applyYears({ years: out.years, currentId: out.currentId }); setYearDelete(null) }} onClose={() => setYearDelete(null)} />}
    {yearDialog && <YearDialog state={yearsState} profileYear={typeof yearDialog === 'string' ? yearDialog : school.schoolYear}
      onDone={(out) => { applyYears({ years: out.years, currentId: out.currentId }); setYearDialog(false) }} onClose={() => setYearDialog(false)} />}
    {legacy && <LegacyMoveDialog report={legacy} required={boot === 'move'}
      onMoved={async () => { applyYears(await listYears()) }} onClose={() => { setLegacy(null); setBoot('ready') }} />}
    {usable && accept === 'ok' && <DongHost onGo={go} />}
    </DongProvider>
    </ReadOnlyProvider>
    </TierProvider>
    </LangProvider>
  )
}
