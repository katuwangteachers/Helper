import { useState } from 'react'
import { useLang } from './LangContext.jsx'
import { readNet, writeNet } from '../lib/skyNet.js'
import useEffects from './useEffects.js'

// sky S3: Settings > Effects and animation. Automatic (the app looks at this computer), Always on, or Off. Reuses .card and the .st-seg control.
const REASON = {
  chosen: 'You turned effects off.',
  'reduce-motion': 'Your computer asks for less motion',
  'data-saver': 'Data Saver is on.',
  'low-memory': 'This computer has little memory.',
  'few-cores': 'This computer has few processor cores.',
  'slow-screen': 'The screen was slow in a quick test.',
}
const CHOICES = [['auto', 'Automatic'], ['on', 'Always on'], ['off', 'Off']]

export default function EffectsCard() {
  const { t } = useLang()
  const fx = useEffects()
  const [net, setNet] = useState(() => readNet())
  const pickNet = (on) => { writeNet(on); setNet(on) }
  const off = fx.level === 'off'
  const reason = REASON[fx.reason] ? t(REASON[fx.reason]) : ''
  return (
    <div className="card fx-card">
      <h3 className="st-title">{t('Effects and animation')}</h3>
      <p className="muted">{t('The moving scenery, cards that slide in and numbers that roll up. Turn them off on a slow or old computer. Automatic looks at this computer and decides.')}</p>
      <div className="st-seg" role="radiogroup" aria-label={t('Effects and animation')}>
        {CHOICES.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={fx.choice === v} className={fx.choice === v ? 'on' : ''} onClick={() => fx.setChoice(v)}>{t(label)}</button>
        ))}
      </div>
      <p className="muted fx-now" role="status" aria-live="polite">
        {fx.probing ? t('Checking this computer...') : `${fx.choice === 'auto' ? `${t('Automatic chose')}: ` : ''}${t(off ? 'Off' : 'On')}.${reason ? ` ${reason}` : ''}`}
      </p>
      {fx.choice === 'auto' && (
        <div className="actions">
          <button type="button" className="btn secondary" onClick={fx.recheck} disabled={fx.probing}>{t('Check again')}</button>
        </div>
      )}
      <hr className="fx-sep" />
      <h4 className="st-title fx-sub">{t("Check today's moon on the internet")}</h4>
      <p className="muted">{t('Once a day Katuwang asks a public almanac when the nearest new, quarter or full moon falls, so the moon on the sign-in picture is exact. Only the date is sent. Nothing about you, your school or your learners. With no internet, the moon is calculated on this computer.')}</p>
      <div className="st-seg" role="radiogroup" aria-label={t("Check today's moon on the internet")}>
        {[[true, 'On'], [false, 'Off']].map(([v, label]) => (
          <button key={label} type="button" role="radio" aria-checked={net === v} className={net === v ? 'on' : ''} onClick={() => pickNet(v)}>{t(label)}</button>
        ))}
      </div>
      <p className="muted fx-now" role="status" aria-live="polite">{t(net ? 'On. The moon is checked against the almanac when there is internet.' : 'Off. The moon is calculated on this computer.')}</p>
    </div>
  )
}
