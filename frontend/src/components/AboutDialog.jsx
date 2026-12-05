import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { Icon } from './Icons.jsx'
import BrandLockup from './BrandLockup.jsx'
import { BRAND, CONTACT } from '../brand.js'
import { useT } from './LangContext.jsx'
import { useTypewriter } from './useMotion.js'
import { dayText } from '../lib/license.js'
import PremiumEmblem from './PremiumEmblem.jsx'
import Disclaimer from './Disclaimer.jsx'
import { fmt } from './AuthScreens.jsx'
import { updateStatus, versionText } from '../lib/update.js'
import './aboutDialog.css'
import './license.css'

// What Katuwang is for (the pop-up behind the trademark in the side panel and the phone top bar). Plain SVG icons, no emoji.
// The five verbs come from BRAND.verbs, so their icons are the same ones the Home hero and the menu use.
// brandtheme S9: compact (no scroll bar at normal window heights) and played like the app's introduction: the lockup draws itself,
// the text and the five verbs come in one after another, the tagline types, the heart beats. Every delay is the `--d` of that element.
const VERB_TEXT = {
  Record: 'Organize and maintain important school records.',
  Check: 'Make checking and assessment tasks more manageable.',
  Manage: 'Keep your teaching and school information organized.',
  Print: 'Prepare and print essential school documents.',
  Teach: 'Support your everyday instructional tasks.',
}
const TAGS = ['#Katuwang', '#TeachersCompanion', '#EdTech', '#TeacherTools', '#TeachingMadeEasier', '#DigitalInnovation']
// the slow clock bezel behind the hero (same drawing idea as the Home watermark)
const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * Math.PI) / 6, r = i % 3 === 0 ? 90 : 94
  return `M${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}L${(100 * Math.sin(a)).toFixed(1)} ${(-100 * Math.cos(a)).toFixed(1)}`
}).join('')
const d = (ms) => ({ '--d': `${ms}ms` })

export default function AboutDialog({ onClose, license, onLegal }) {
  const t = useT()
  const tag = useTypewriter(BRAND.tagline, { speed: 45, delay: 2300 })
  const [version, setVersion] = useState('')
  useEffect(() => { updateStatus().then((st) => setVersion(versionText(st))).catch(() => {}) }, []) // update S2: an older server has no such route, then no version line
  return (
    <Modal title={t('About Katuwang')} onClose={onClose} wide className="about-modal">
      <div className="about">
        <header className="ab-hero">
          <div className="ab-bg" aria-hidden="true">
            <svg viewBox="-110 -110 220 220" width="300" height="300">
              <circle r="100" fill="none" stroke="currentColor" strokeWidth="3" />
              <circle r="86" fill="none" stroke="currentColor" strokeWidth="1" />
              <path d={TICKS} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            </svg>
          </div>
          <BrandLockup variant="full" size={62} motion="intro" className="ab-lock" />
          <div className="ab-hero-text">
            <h4 className="ab-hook" style={d(1000)}><Icon name="megaphone" size={22} /><span>{t('TEACHERS, YOU DON’T HAVE TO DO EVERYTHING THE HARD WAY!')}</span></h4>
            <p className="ab-tag tw" style={d(1250)}>
              <span className="tw-ghost">{BRAND.tagline}</span>
              <span className="tw-live" aria-hidden="true">{tag.text}{tag.typing && <i className="tw-caret" />}</span>
            </p>
          </div>
        </header>

        <div className="ab-body">
          <div className="ab-story">
            <p className="ab-meet ab-up" style={d(1300)}>{t('Meet KATUWANG – Teacher’s Companion')}</p>
            <p className="ab-up" style={d(1450)}>{t('Teaching is already a big responsibility. From recording grades and checking outputs to managing school records, preparing instructional materials, and printing reports — every task takes time and effort.')}</p>
            <p className="ab-up" style={d(1650)}><strong>{t('That’s why KATUWANG is here to help!')}</strong> {t('A digital companion designed to make teachers’ administrative and instructional responsibilities simpler, more organized, and more manageable.')}</p>
          </div>
          <div className="ab-side">
            <p className="ab-lead ab-up" style={d(1750)}><Icon name="sparkles" size={20} /><span>{t('One companion. Multiple ways to make work easier.')}</span></p>
            <ul className="ab-verbs">
              {BRAND.verbs.map((v, i) => (
                <li key={v.word} style={d(1900 + i * 120)}>
                  <span className="ab-ico"><Icon name={v.icon} size={20} /></span>
                  <span><b>{t(v.word).toUpperCase()}</b> – {t(VERB_TEXT[v.word])}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <footer className="ab-foot">
          {license?.licensee && <p className="ab-lic">{license.tier === 'premium' ? <PremiumEmblem size={18} /> : <Icon name="key" size={16} />}<span>{fmt(t('Licensed to {name}, until {date}.'), { name: license.licensee.name, date: dayText(license.licensee.expires) })}</span></p>}
          <p className="ab-up" style={d(2700)}>{t('Less time struggling with paperwork. More time focusing on what truly matters —')} <strong>{t('TEACHING AND LEARNING.')}</strong> {t('Because every teacher deserves a reliable companion.')}</p>
          <p className="ab-contact ab-up" style={d(2780)}>
            <b>{t('Contact')}:</b>
            <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
            <a href={CONTACT.facebook} target="_blank" rel="noopener noreferrer"><Icon name="globe" size={14} /> {CONTACT.facebookLabel}</a>
            {onLegal && <button type="button" className="linklike" onClick={onLegal}>{t('Terms and Privacy')}</button>}
            <a href="/NOTICES.txt" target="_blank" rel="noopener noreferrer">{t('Open-source notices')}</a>
            {version && <span className="ab-ver">{t('Version')} {version}</span>}
          </p>
          <Disclaimer className="ab-up" />
          <div className="ab-row">
            <p className="ab-sign ab-up" style={d(2850)}><span className="about-heart"><Icon name="heart" size={20} /></span><span>{t('KATUWANG – Teacher’s Companion')}</span></p>
            <ul className="ab-tags" aria-label="Hashtags">{TAGS.map((x, i) => <li key={x} style={d(3000 + i * 70)}>{x}</li>)}</ul>
          </div>
        </footer>
      </div>
    </Modal>
  )
}
