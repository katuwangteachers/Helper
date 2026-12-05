import { chipOf } from '../lib/license.js'
import { useT } from './LangContext.jsx'
import { fmt } from './AuthScreens.jsx'
import PremiumEmblem from './PremiumEmblem.jsx'
import './license.css'

// Top-bar status chip. Nothing while the build does not enforce licenses. A click opens the License page.
export default function LicenseChip({ license, onOpen }) {
  const t = useT()
  const c = chipOf(license)
  if (!c) return null
  const premium = license.tier === 'premium'
  return (
    <button type="button" className={`chip lic-chip ${c.tone}${premium ? ' prem-chip' : ''}`} onClick={onOpen} title={fmt(t(c.title), { n: c.n })}>
      {premium && <PremiumEmblem size={18} />}{fmt(t(c.text), { n: c.n })}
    </button>
  )
}
