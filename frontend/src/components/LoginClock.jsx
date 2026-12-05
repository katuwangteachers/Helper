import { useState } from 'react'
import { useLang } from './LangContext.jsx'
import { CLOCK24_KEY, cleanClock24, dateText, greetingOf, moodOf, timeParts } from '../lib/clockText.js'
import './loginClock.css'

const readHour24 = () => { try { return cleanClock24(localStorage.getItem(CLOCK24_KEY)) } catch { return false } }
const saveHour24 = (on) => { try { localStorage.setItem(CLOCK24_KEY, on ? '1' : '0') } catch { /* private mode: the choice just lasts until reload */ } }

// lively L2/L3: time, date and greeting for the sign-in page. Uses only the PC clock (`now`, from the stage's one minute clock),
// the language and one browser setting. Never touches the form. The colon pulse is CSS only.
export default function LoginClock({ now = new Date(), mood }) {
  const { lang, t } = useLang()
  const [hour24, setHour24] = useState(readHour24)

  const p = timeParts(now, hour24)
  const flip = () => { const next = !hour24; setHour24(next); saveHour24(next) }
  const label = hour24 ? t('Switch to 12-hour time') : t('Switch to 24-hour time')
  return (
    <div className="login-clock" data-mood={mood ?? moodOf(now)}>
      <p className="lc-greet">{t(greetingOf(now))}</p>
      <time className="lc-time" dateTime={`${p.h}:${p.m}`}>
        <span>{p.h}</span><span className="lc-colon">:</span><span>{p.m}</span>
        {p.suffix && <small className="lc-suffix">{p.suffix}</small>}
      </time>
      <p className="lc-date">{dateText(now, lang)}</p>
      <button type="button" className="auth-link lc-flip" onClick={flip} aria-pressed={hour24} title={label} aria-label={label}>
        {hour24 ? '24h' : '12h'}
      </button>
    </div>
  )
}
