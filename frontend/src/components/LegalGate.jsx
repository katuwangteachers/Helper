import { useEffect, useRef, useState } from 'react'
import { useT } from './LangContext.jsx'
import { Icon } from './Icons.jsx'
import LegalDialog from './LegalDialog.jsx'
import { useDialogFocus } from './useDialogFocus.js'
import { LEGAL_IDS, LEGAL_TITLES, LEGAL_VERSION } from '../lib/legal.js'
import { LEGAL_ICONS } from '../lib/legalView.js'
import './legalDialog.css'

const PROMISES = [
  { ico: 'database', head: 'Stays on this computer', text: 'Your classes, learners and grades are saved here, not on our servers.' },
  { ico: 'backup', head: 'You stay in control', text: 'Back up or erase everything whenever you like.' },
  { ico: 'report', head: 'An independent tool', text: 'Not made or endorsed by DepEd. Check every output before you submit it.' },
]

// First run (and again whenever LEGAL_VERSION changes): the teacher confirms two things before using the app. Shown after sign-in, over the app.
// It has no close button and Esc does nothing: the choices are Accept (both boxes ticked) or sign out.
export default function LegalGate({ onAccept, onDecline }) {
  const t = useT()
  const [terms, setTerms] = useState(false)
  const [adult, setAdult] = useState(false)
  const [read, setRead] = useState(null) // id of the text open on top
  const [busy, setBusy] = useState(false)
  const first = useRef(null)
  const box = useRef(null)
  useDialogFocus(box) // comply C8
  useEffect(() => { first.current?.focus() }, [])
  const ok = terms && adult && !busy
  const accept = async () => { setBusy(true); try { await onAccept() } finally { setBusy(false) } }
  return (
    <>
      <div className="modal-back" role="presentation">
        <div ref={box} tabIndex={-1} className="modal legal-gate" role="dialog" aria-modal="true" aria-labelledby="legal-gate-title" aria-describedby="legal-gate-intro">
          <div className="lgt-hero">
            <span className="lgt-emblem" aria-hidden="true"><Icon name="lock" size={26} /></span>
            <div>
              <h3 id="legal-gate-title">{t('Before you start')}</h3>
              <p id="legal-gate-intro">{t('Katuwang keeps your school data on this computer only. Please read how it works and confirm the two lines below.')}</p>
            </div>
          </div>
          <div className="lgt-body">
            <ul className="lgt-promises">
              {PROMISES.map((p) => (
                <li key={p.head}>
                  <span className="lgt-pico"><Icon name={p.ico} size={18} /></span>
                  <b>{t(p.head)}</b>
                  <span>{t(p.text)}</span>
                </li>
              ))}
            </ul>
            <p className="lgt-label">{t('Read the full texts')}</p>
            <div className="lgt-docs">
              {LEGAL_IDS.slice(0, 4).map((k) => (
                <button key={k} type="button" className="lgt-doc" onClick={() => setRead(k)}>
                  <Icon name={LEGAL_ICONS[k]} size={17} />
                  <span>{t(LEGAL_TITLES[k])}</span>
                  <Icon name="arrow" size={15} />
                </button>
              ))}
            </div>
            <div className="lgt-agree">
              <label className="lgt-check"><input ref={first} type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> <span>{t('I have read and accept the Terms of Service and the Privacy Policy.')}</span></label>
              <label className="lgt-check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /> <span>{t('I am a teacher or authorized school staff, 18 or older, and I may use the learner information I enter here.')}</span></label>
            </div>
            <div className="lgt-foot">
              <span className="lg-chip">{t('Version')} {LEGAL_VERSION}</span>
              <div className="lgt-btns">
                <button type="button" className="btn secondary" onClick={onDecline}>{t('I do not accept (sign out)')}</button>
                <button type="button" className="btn" disabled={!ok} onClick={accept}>{t('Accept and continue')}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
      {read && <LegalDialog start={read} onClose={() => setRead(null)} />}
    </>
  )
}
