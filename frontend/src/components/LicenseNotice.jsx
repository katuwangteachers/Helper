import { useState } from 'react'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'
import { fmt } from './AuthScreens.jsx'
import { readPref, writePref } from '../lib/auth.js'
import { noticeDue, noticeKey, noticeText, dayText, deviceNoticeText, deviceNoticeDue, deviceNoticeKey } from '../lib/license.js'
import './license.css'

// Home notice (plan S6): 14 days before the end and during grace. Plain words. "Renew" and "Not now" are the same size and both have words (C9: no hidden way out). Not now hides it for the day.
export default function LicenseNotice({ license, onGo }) {
  const t = useT()
  const [gone, setGone] = useState(() => readPref('licenseNote') || '')
  const [devGone, setDevGone] = useState(() => readPref('licenseDevNote') || '')
  if (deviceNoticeDue(license, devGone)) { // devlock S3: a code that is not for this computer; the same two buttons, both with words
    const closeDev = () => { const k = deviceNoticeKey(license); writePref('licenseDevNote', k); setDevGone(k) }
    return (
      <div className="card lic-notice bad" role="status">
        <Icon name="key" size={22} />
        <p>{t(deviceNoticeText(license))}</p>
        <div className="lic-notice-btns">
          <button type="button" className="btn" onClick={() => onGo('license')}>{t('Ask for a code')}</button>
          <button type="button" className="btn secondary" onClick={closeDev} title={t('Hide for today')}>{t('Not now')}</button>
        </div>
      </div>
    )
  }
  if (!noticeDue(license, gone)) return null
  const m = noticeText(license)
  const close = () => { const k = noticeKey(license); writePref('licenseNote', k); setGone(k) }
  return (
    <div className={`card lic-notice${license.state === 'grace' ? ' bad' : ''}`} role="status">
      <Icon name="key" size={22} />
      <p>{fmt(t(m.text), { n: m.n, date: dayText(license.licensee.expires) })}</p>
      <div className="lic-notice-btns">
        <button type="button" className="btn" onClick={() => onGo('license')}>{t('Renew')}</button>
        <button type="button" className="btn secondary" onClick={close} title={t('Hide for today')}>{t('Not now')}</button>
      </div>
    </div>
  )
}
