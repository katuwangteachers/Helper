import { useSyncExternalStore } from 'react'
import { effects } from '../lib/effectsStore.js'

// sky S2: { choice: 'auto'|'on'|'off', level: 'full'|'off', reason, reduced, probing } plus setChoice and recheck.
export default function useEffects() {
  const snap = useSyncExternalStore(effects.subscribe, effects.getSnapshot, effects.getSnapshot)
  return { ...snap, setChoice: effects.setChoice, recheck: effects.recheck }
}
