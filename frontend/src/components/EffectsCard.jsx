import { useLang } from './LangContext.jsx'
import useEffects from './useEffects.js'

// The moon check against the internet (skyNet.js) has no switch here any more: it is always on (default ON in readNet), and falls back to the computer's own calculation when offline.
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
    </div>
  )
}
