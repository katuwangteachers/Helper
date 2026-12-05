// comply C3b: how the legal texts are DRAWN (pure helpers, tested in test/legalView.test.js). The texts and parseLegal stay in lib/legal.js.
export const LEGAL_ICONS = { terms: 'report', privacy: 'lock', refund: 'back', storage: 'database', price: 'items' }

// "Terms of Service - Katuwang   (draft v0.2, [DATE])" -> { title, sub, meta }
export function splitTitle(h) {
  let s = String(h).trim(), meta = ''
  const m = /\(([^()]*)\)\s*$/.exec(s)
  if (m) { meta = m[1].replace(/,?\s*\[DATE\]/g, '').trim(); s = s.slice(0, m.index).trim() }
  const parts = s.split(/\s+[-\u2013\u2014]\s+/)
  return { title: (parts[0] || s).trim(), sub: parts.slice(1).join(' - ').trim(), meta }
}

// "**What Katuwang is.** A program ..." -> { lead: 'What Katuwang is.', rest: 'A program ...' }; no bold start -> lead ''
export function splitLead(item) {
  const m = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(String(item).trim())
  return m ? { lead: m[1].trim(), rest: m[2] } : { lead: '', rest: String(item).trim() }
}

// Minutes to read (about 200 words a minute, at least 1).
export const readMinutes = (text) => Math.max(1, Math.round(String(text).split(/\s+/).filter(Boolean).length / 200))

// Roving tab keys: which tab id is next for a key (arrows, Home, End); null for other keys.
export function nextTab(ids, current, key) {
  const i = ids.indexOf(current)
  if (i < 0) return null
  if (key === 'ArrowDown' || key === 'ArrowRight') return ids[(i + 1) % ids.length]
  if (key === 'ArrowUp' || key === 'ArrowLeft') return ids[(i - 1 + ids.length) % ids.length]
  if (key === 'Home') return ids[0]
  if (key === 'End') return ids[ids.length - 1]
  return null
}
