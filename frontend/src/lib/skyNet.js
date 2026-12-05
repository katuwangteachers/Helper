// sky S8: the moon check against the internet. Pure helpers plus one fetch; no React. The browser only ever calls OUR backend (/api/sky/moon),
// never another site (the page's connect-src stays 'self'). The answer is one real moon event (new, quarter or full) with its exact time, used as an
// anchor: we compare it with our own calculation at that moment and keep the small difference as an offset. Anything wrong or missing = offset 0.
import { moonPhase } from './sky.js'

export const SKY_NET_KEY = 'katuwang.sky.net'
export const OFFSET_KEY = 'katuwang.sky.moon'   // { day: 'YYYY-MM-DD', offset } so a reload the same day does not ask again
export const NET_TIMEOUT_MS = 4000
export const MAX_OFFSET = 0.035                 // about one day of the month; a bigger gap means a bad answer, so it is ignored
const TARGET = { 'new moon': 0, 'first quarter': 0.25, 'full moon': 0.5, 'last quarter': 0.75 }

export const cleanNet = (v) => v !== '0' && v !== false && v !== 'off'            // default ON: only an explicit "off" turns it off
export const readNet = (storage = globalThis.localStorage) => { try { return cleanNet(storage?.getItem(SKY_NET_KEY)) } catch { return true } }
export const writeNet = (on, storage = globalThis.localStorage) => { try { storage?.setItem(SKY_NET_KEY, on ? '1' : '0') } catch { /* private mode: lasts until reload */ } }

const wrap = (d) => ((((d + 0.5) % 1) + 1) % 1) - 0.5                              // -0.5 .. 0.5
// The backend gives { ok: true, anchor: { phase: 'Full Moon', at: '2026-12-24T01:28:00Z' } }. Returns the offset or null when it cannot be trusted.
export const offsetFromAnchor = (anchor) => {
  const want = TARGET[String(anchor?.phase ?? '').trim().toLowerCase()]
  const at = new Date(anchor?.at)
  if (want === undefined || Number.isNaN(+at)) return null
  const off = wrap(want - moonPhase(at).phase)
  return Math.abs(off) <= MAX_OFFSET ? Math.round(off * 1e5) / 1e5 : null
}

export const dayKey = (d = new Date()) => new Date(+d + 8 * 3600000).toISOString().slice(0, 10) // the Manila day, as the backend caches it
export const readCached = (day, storage = globalThis.localStorage) => {
  try { const v = JSON.parse(storage?.getItem(OFFSET_KEY) ?? 'null'); return v && v.day === day && Number.isFinite(v.offset) ? v.offset : null } catch { return null }
}
export const writeCached = (day, offset, storage = globalThis.localStorage) => { try { storage?.setItem(OFFSET_KEY, JSON.stringify({ day, offset })) } catch { /* fine */ } }

// Never throws, never waits longer than NET_TIMEOUT_MS, never shows an error. null = no news.
export async function fetchMoonOffset(day, { fetchFn = globalThis.fetch, timeoutMs = NET_TIMEOUT_MS } = {}) {
  if (typeof fetchFn !== 'function') return null
  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = setTimeout(() => ctl?.abort(), timeoutMs)
  try {
    const res = await Promise.race([
      fetchFn(`/api/sky/moon?date=${encodeURIComponent(day)}`, { credentials: 'same-origin', signal: ctl?.signal }),
      new Promise((_, no) => setTimeout(() => no(new Error('timeout')), timeoutMs + 50)),
    ])
    if (!res?.ok) return null
    const body = await res.json()
    return body?.ok ? offsetFromAnchor(body.anchor) : null
  } catch { return null } finally { clearTimeout(timer) }
}
