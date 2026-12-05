import { useEffect, useState } from 'react'
import { Icon } from './Icons.jsx'
import LegalDialog from './LegalDialog.jsx'
import { useLang } from './LangContext.jsx'
import { LEGAL_KEY, LEGAL_VERSION, acceptedDay, cleanAccepted } from '../lib/legal.js'
import { getMeta } from '../db/db.js'
import './license.css'

// "Terms and Privacy" card: shows that the teacher accepted the Terms (version and day) and opens the texts again at any time.
// Used on the License page and in Settings. Using the app is the acceptance: the first-run gate (LegalGate) saved it, so no checkbox is needed here.
export default function LegalCard() {
  const { t, lang } = useLang()
  const [open, setOpen] = useState(false)
  const [accepted, setAccepted] = useState(null)
  useEffect(() => { getMeta(LEGAL_KEY).then((v) => setAccepted(cleanAccepted(v))).catch(() => {}) }, [])
  const day = accepted ? acceptedDay(accepted.at, lang === 'fil' ? 'fil-PH' : 'en-PH') : ''
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), t(k))
  return (
    <div className="card legal-card">
      <h3><Icon name="report" size={18} /> {t('Terms and Privacy')}</h3>
      <p className="legal-card-status" role="status">
        <Icon name="tick" size={16} />
        <span>{accepted ? fmt('You accepted version {v} on {d}.', { v: accepted.version, d: day }) : fmt('By using Katuwang you accept the Terms of Service and the Privacy Policy (version {v}).', { v: LEGAL_VERSION })}</span>
      </p>
      <p className="auth-help">{t('Using Katuwang means you accept these texts. You can read them again here any time.')}</p>
      <div className="actions"><button type="button" className="btn secondary" onClick={() => setOpen(true)}>{t('Read Terms and Privacy')}</button></div>
      {open && <LegalDialog onClose={() => setOpen(false)} />}
    </div>
  )
}
