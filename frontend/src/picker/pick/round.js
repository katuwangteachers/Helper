// picker S10: the round of one list, remembered on this device (pure; the storage itself is passed in).
import { hashSeed } from '../stage/waiting.js'
import { initDraw } from './draw.js'

export const ROUND_PREFIX = 'picker.round.'
export const MAX_HISTORY = 200
export const roundStorageKey = (listKey) => ROUND_PREFIX + String(listKey || 'quick')
// Ids are positional (i1, i2...), so the saved round is only valid for the same texts in the same order.
export const itemsSig = (items) => hashSeed((items || []).map((i) => i.text))

export const serializeRound = (st, items) => JSON.stringify({ sig: itemsSig(items), repeats: !!st.repeats, round: st.round, history: st.history.slice(-MAX_HISTORY) })

// Text -> draw state for these items. Anything wrong, old or for other texts gives a fresh state (keeping `repeats` when it can).
export function parseRound(text, items, fallbackRepeats = false) {
  try {
    const d = JSON.parse(text)
    const ids = new Set((items || []).map((i) => i.id))
    const repeats = typeof d.repeats === 'boolean' ? d.repeats : !!fallbackRepeats
    if (d.sig !== itemsSig(items) || !Array.isArray(d.round) || !Array.isArray(d.history)) return initDraw(repeats)
    const ok = (a) => a.filter((id) => typeof id === 'string' && ids.has(id))
    return { repeats, round: ok(d.round), history: ok(d.history).slice(-MAX_HISTORY) }
  } catch { return initDraw(fallbackRepeats) }
}

export const loadRound = (store, listKey, items, fallbackRepeats) => {
  let t = null
  try { t = store?.getItem(roundStorageKey(listKey)) } catch { /* private mode */ }
  return t ? parseRound(t, items, fallbackRepeats) : initDraw(fallbackRepeats)
}
export const saveRound = (store, listKey, st, items) => { try { store?.setItem(roundStorageKey(listKey), serializeRound(st, items)) } catch { /* private mode */ } }

// The last n picks as texts, newest first.
export function historyTexts(items, st, n = 8) {
  const by = new Map((items || []).map((i) => [i.id, i.text]))
  return st.history.slice(-n).reverse().map((id) => by.get(id)).filter(Boolean)
}
