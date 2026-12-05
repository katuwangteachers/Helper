import Disclaimer from '../components/Disclaimer.jsx'
import { useEffect, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader.jsx'
import { Icon } from '../components/Icons.jsx'
import BrandLockup from '../components/BrandLockup.jsx'
import { TOOLS, SECTIONS, PAGES } from '../nav.js'
import { BRAND } from '../brand.js'
import { useT } from '../components/LangContext.jsx'
import HeartbeatDivider from '../components/HeartbeatDivider.jsx'
import { useReveal, useCountUp, useTabHidden, useTypewriter } from '../components/useMotion.js'
import { getAll } from '../db/db.js'
import TodayCard from '../components/TodayCard.jsx'
import LicenseNotice from '../components/LicenseNotice.jsx'

// Real local counts, not marketing numbers: they roll up once. Nothing is shown until there is something to count.
function Stat({ n, label }) {
  const v = useCountUp(n)
  return <li><b>{v}</b><span>{label}</span></li>
}
// A line that types itself. The full text stays in the layout (invisible but readable by screen readers), so the hero never changes height.
function TypeLine({ tw, text, className }) {
  return (
    <p className={`${className} tw`}>
      <span className="tw-ghost">{text}</span>
      <span className="tw-live" aria-hidden="true">{tw.text}{tw.typing && <i className="tw-caret" />}</span>
    </p>
  )
}
function HomeStats() {
  const t = useT()
  const [c, setC] = useState(null)
  useEffect(() => {
    let live = true
    Promise.all([getAll('learners'), getAll('tests'), getAll('scores')])
      .then(([a, b, d]) => { if (live) setC({ learners: a.length, tests: b.length, sheets: d.length }) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  if (!c || c.learners + c.tests + c.sheets === 0) return null
  return (
    <ul className="home-stats" aria-label={t('Your work so far')}>
      <Stat n={c.learners} label={t('Learners')} />
      <Stat n={c.tests} label={t('Tests made')} />
      <Stat n={c.sheets} label={t('Sheets checked')} />
    </ul>
  )
}

// Watermark: a clock bezel (60 ticks, every fifth longer) that turns very slowly behind the hero.
const WM_TICKS = Array.from({ length: 60 }, (_, i) => { const a = (i * 6 * Math.PI) / 180, r1 = i % 5 === 0 ? 74 : 79, r2 = 84; return `M${(r1 * Math.sin(a)).toFixed(1)} ${(-r1 * Math.cos(a)).toFixed(1)}L${(r2 * Math.sin(a)).toFixed(1)} ${(-r2 * Math.cos(a)).toFixed(1)}` }).join('')

export default function HomePage({ onGo, schoolDone, school, license }) {
  const t = useT()
  const page = useRef(null)
  useReveal(page)
  const hidden = useTabHidden()
  // The tagline types after the emblem has drawn and the name has come out; the about line types when the tagline is done. Once per session.
  const tagTw = useTypewriter(BRAND.tagline, { speed: 55, delay: 2600, id: 'home-tag' })
  const aboutText = t(BRAND.positioning)
  const aboutTw = useTypewriter(aboutText, { speed: 16, delay: 250, start: tagTw.done, id: 'home-about' })
  // The Filipino tagline is the same in both languages; the about line and the verbs follow the language.
  return (
    <section className="page" ref={page}>
      <PageHeader id="home" onGo={onGo} />

      <section className={`brand-hero${hidden ? ' paused' : ''}`} aria-label={`${BRAND.name}, ${BRAND.subtitle}`}>
        <div className="brand-hero-bg" aria-hidden="true">
          <svg viewBox="-110 -110 220 220" width="340" height="340">
            <circle r="100" fill="none" stroke="currentColor" strokeWidth="3" />
            <circle r="86" fill="none" stroke="currentColor" strokeWidth="1" />
            <path d={WM_TICKS} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          </svg>
        </div>
        <BrandLockup variant="full" size={92} motion="loop" className="brand-hero-lock" />
        <div>
          <TypeLine tw={tagTw} text={BRAND.tagline} className="brand-hero-tag" />
          <TypeLine tw={aboutTw} text={aboutText} className="brand-hero-about" />
        </div>
        <ul className="brand-verbs" aria-label={t('What Katuwang is for')}>
          {BRAND.verbs.map((v) => <li key={v.word}><Icon name={v.icon} size={18} />{t(v.word)}</li>)}
        </ul>
      </section>
      <HeartbeatDivider />
      <LicenseNotice license={license} onGo={onGo} />
      <HomeStats />
      <TodayCard school={school} onGo={onGo} />

      <div className={`card setup ${schoolDone ? 'ok' : 'todo'}`}>
        <span className="setup-ico"><Icon name={schoolDone ? 'tick' : 'school'} size={22} /></span>
        <div className="setup-text">
          {schoolDone
            ? <><strong>{school.schoolName}</strong><span className="muted">{t('School year')} {school.schoolYear}</span></>
            : <><strong>{t('Set up your school first')}</strong><span className="muted">{t('It is printed on every answer sheet and report.')}</span></>}
        </div>
        <button type="button" className={schoolDone ? 'btn secondary' : 'btn'} onClick={() => onGo('school')}>
          {schoolDone ? t('Edit') : t('Set up school')}
        </button>
      </div>

      <h3 className="section-title">{t('Your tools')}</h3>
      <div className="tool-grid">
        {TOOLS.map((tool) => (
          <button key={tool.id} type="button" className="card tool-card" onClick={() => onGo(tool.steps[0])}>
            <span className="tool-ico"><Icon name={tool.icon} size={26} /></span>
            <strong>{t(tool.name)}</strong>
            <span className="muted">{t(tool.description)}</span>
            <span className="tool-steps">{tool.steps.map((s) => t(PAGES[s].label)).join(' › ')}</span>
            <span className="open-link">{t('Open')} <Icon name="arrow" size={16} /></span>
          </button>
        ))}
        <div className="card tool-card placeholder" aria-hidden="true">
          <span className="tool-ico"><Icon name="plus" size={26} /></span>
          <strong>{t('More tools soon')}</strong>
          <span className="muted">{t('New tools will appear here and in the side menu.')}</span>
        </div>
      </div>

      <h3 className="section-title">{t('Reports and data')}</h3>
      <div className="tool-grid">
        {SECTIONS.map((sec) => (
          <button key={sec.id} type="button" className="card tool-card" onClick={() => onGo(sec.items[0])}>
            <span className="tool-ico"><Icon name={sec.icon} size={26} /></span>
            <strong>{t(sec.label)}</strong>
            <span className="muted">{t(sec.description)}</span>
            <span className="tool-steps">{sec.items.map((s) => t(PAGES[s].label)).join(' › ')}</span>
            <span className="open-link">{t('Open')} <Icon name="arrow" size={16} /></span>
          </button>
        ))}
      </div>
      <Disclaimer />
    </section>
  )
}
