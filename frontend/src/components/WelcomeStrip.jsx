import { useContext } from 'react'
import { useLang } from './LangContext.jsx'
import { StageNow } from './stageNow.js'
import { welcomeLine } from '../lib/welcome.js'
import './welcomeStrip.css'

// lively L5: one quiet product line under the sign-in card (EN or Filipino). Plain text, no focus, no timer, no motion:
// it changes when the stage's minute clock says so. It is not a live region, so a screen reader is not interrupted.
export default function WelcomeStrip() {
  const { t } = useLang()
  const now = useContext(StageNow) || new Date()
  return <p className="auth-welcome">{t(welcomeLine(now))}</p>
}
