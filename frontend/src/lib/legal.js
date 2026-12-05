// comply C3: the legal texts (src/data/legal/*.md), the version a teacher accepted, and a tiny reader that turns the text into blocks.
// Pure functions only, so they are tested (test/legal.test.js). The pop-ups are LegalDialog.jsx and LegalGate.jsx.
// Change LEGAL_VERSION whenever the texts change in a way the teacher should accept again (the date of the change, YYYY-MM-DD).
export const LEGAL_VERSION = '2026-12-06'
export const LEGAL_KEY = 'legalAccepted' // one app setting (server list SETTING_KEYS in appdata.py and db.js)
export const LEGAL_IDS = ['terms', 'privacy', 'refund', 'storage', 'price']
export const LEGAL_TITLES = {
  terms: 'Terms of Service', privacy: 'Privacy Policy', refund: 'Refund Policy', storage: 'What Katuwang stores on this device', price: 'Price and fees',
}

// The saved acceptance is good only when it is for this version and says the teacher confirmed being an authorized adult.
export function cleanAccepted(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const version = typeof v.version === 'string' ? v.version : ''
  const at = typeof v.at === 'string' && !Number.isNaN(Date.parse(v.at)) ? v.at : ''
  if (!version || !at) return null
  return { version, at, adult: v.adult === true }
}
export const needsAcceptance = (saved, version = LEGAL_VERSION) => { const a = cleanAccepted(saved); return !(a && a.adult && a.version === version) }
// The day the teacher accepted, in the teacher's own local day and language (the saved time is UTC, so slicing it could show the day before).
export function acceptedDay(at, locale = 'en-PH') {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}
export const makeAccepted = (now = new Date(), version = LEGAL_VERSION) => ({ version, at: now.toISOString(), adult: true })

// Marks left in the drafts for the seller to fill: [FILL ...] and [DECIDE ...]. The pop-up shows them highlighted so none is missed.
export const BLANK = /\[(?:FILL|DECIDE)[^\]]*\]/g
export const countBlanks = (text) => (String(text).match(BLANK) || []).length

// Text -> blocks: { t: 'h1'|'h2'|'p'|'ul'|'ol'|'table', ... }. Supports only what the legal files use: # ## headings, "- " lists, "1. " lists, | tables, paragraphs.
export function parseLegal(text) {
  const lines = String(text).replace(/\r/g, '').split('\n')
  const out = []
  let i = 0
  const isTable = (s) => /^\s*\|/.test(s)
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    let m
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) { out.push({ t: m[1].length === 1 ? 'h1' : 'h2', text: m[2].trim() }); i++; continue }
    if (isTable(line)) {
      const rows = []
      while (i < lines.length && isTable(lines[i])) { rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); i++ }
      const body = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c)))
      out.push({ t: 'table', head: body[0] || [], rows: body.slice(1) })
      continue
    }
    if (/^\s*-\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*-\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*-\s+/, '')); i++ }
      out.push({ t: 'ul', items }); continue
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = []
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, '')); i++ }
      out.push({ t: 'ol', items }); continue
    }
    const para = [line.trim()]; i++
    while (i < lines.length && lines[i].trim() && !/^(#|\||\s*-\s|\s*\d+\.\s)/.test(lines[i])) { para.push(lines[i].trim()); i++ }
    out.push({ t: 'p', text: para.join(' ') })
  }
  return out
}

// One line of text -> pieces: { k: 'text'|'b'|'todo', s }. **bold** and the [FILL]/[DECIDE] marks. No HTML is ever built from the text.
export function inlinePieces(s) {
  const out = []
  const re = /\*\*([^*]+)\*\*|\[(?:FILL|DECIDE)[^\]]*\]/g
  let last = 0, m
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ k: 'text', s: s.slice(last, m.index) })
    out.push(m[1] !== undefined ? { k: 'b', s: m[1] } : { k: 'todo', s: m[0] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ k: 'text', s: s.slice(last) })
  return out
}

// comply C4: the word typed to confirm "Erase all data". The server checks the same word (backend/app/erase.py CONFIRM_WORD).
export const ERASE_WORD = 'ERASE'
export const canErase = (password, word) => typeof password === 'string' && password.length > 0 && String(word).trim() === ERASE_WORD
