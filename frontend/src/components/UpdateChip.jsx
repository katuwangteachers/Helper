import { useT } from './LangContext.jsx'
import { chipPhase } from '../lib/update.js'

// Top-bar chip beside the license chip (plan "update" S7). Only shows when there is something to do. A click opens Settings > Updates.
const TEXT = { available: 'New version', downloading: 'Downloading update...', ready: 'Update ready' }
export default function UpdateChip({ update, onOpen }) {
  const t = useT()
  const p = chipPhase(update?.st)
  if (!p) return null
  return <button type="button" className={`chip ${p === 'ready' ? 'good' : 'dim'} upd-chip`} onClick={onOpen} title={t('Open Settings > Updates')}>{t(TEXT[p])}</button>
}
