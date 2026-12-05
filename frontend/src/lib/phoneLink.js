// s33: phone connect, laptop side. Pure helpers plus thin calls to /api/phone/* (this PC only). The phone takes the pictures,
// every picture arrives here as a File and goes to the Check queue like an upload. Nothing is sent back to the phone but the language.
import { qrMatrix, qrRuns } from './qr.js'

export const TICKET_REFRESH_MS = 45000 // the server keeps a ticket for 60 s; a new one every 45 s until a phone joins
export const POLL_FAST_MS = 1500 // while a phone is connected or the pop-up is open
export const POLL_SLOW_MS = 5000 // the Check page is open but nothing is going on

// 'http://192.168.1.5:5000' -> '192.168.1.5:5000'
export const hostOf = (base) => String(base || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '')
// the short address a person can type on the phone
export const phoneAddress = (base) => (base ? `${hostOf(base)}/phone` : '')
// what the QR code says; the ticket sits after the # so it never reaches a log
export const phoneUrl = (base, ticket) => (base && ticket ? `http://${hostOf(base)}/phone#link=${ticket}` : '')
// '123456' -> '123 456'
export const formatPin = (pin) => { const s = String(pin || '').replace(/\D/g, ''); return s.length === 6 ? `${s.slice(0, 3)} ${s.slice(3)}` : s }
// which of the PC's addresses to show: the one the teacher chose if it is still there, else the first
export const pickBase = (urls, chosen) => (urls || []).includes(chosen) ? chosen : (urls || [])[0] || ''
// the QR as a list of dark runs for an SVG; null when the text does not fit
export function qrShape(text) {
  const m = text ? qrMatrix(text, { ecc: 'M' }) : null
  return m ? { size: m.size, runs: qrRuns(m) } : null
}

export const extOf = (type) => (/png/i.test(type) ? 'png' : 'jpg')
export const photoFile = (blob, n) => new File([blob], `phone-${String(n).padStart(3, '0')}.${extOf(blob.type)}`, { type: blob.type || 'image/jpeg' })

const json = async (res) => (res.ok ? res.json().catch(() => ({})) : null)

export async function makeTicket(lang, fetchFn = fetch) {
  const res = await fetchFn('/api/phone/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) })
  if (res.status === 409) return { connected: true }
  const out = await json(res)
  if (!out) throw new Error('ticket')
  return { ticket: out.ticket, pin: out.pin, expiresIn: out.expiresIn }
}
export async function getStatus(fetchFn = fetch) {
  const out = await json(await fetchFn('/api/phone/status'))
  if (!out) throw new Error('status')
  return { connected: !!out.connected, waiting: Number(out.waiting) || 0, received: Number(out.received) || 0, lang: out.lang }
}
export const sendLang = (lang, fetchFn = fetch) => fetchFn('/api/phone/lang', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) }).catch(() => {})
export const disconnectPhone = (fetchFn = fetch) => fetchFn('/api/phone/disconnect', { method: 'POST' }).catch(() => {})
export async function getLanUrls(fetchFn = fetch) {
  const out = await json(await fetchFn('/api/lan'))
  return Array.isArray(out?.urls) ? out.urls : []
}

// Take every waiting picture: fetch it, hand it over, delete it on the PC. `seen` (a Set) makes a picture count once even if the delete fails.
// onFile(file) runs before the delete, so a picture is never lost; a failed fetch is left for the next round. -> how many were handed over
export async function drainInbox({ fetchFn = fetch, seen, count = 0, onFile }) {
  const list = await json(await fetchFn('/api/phone/inbox'))
  if (!Array.isArray(list)) return 0
  let taken = 0
  for (const p of list) {
    try {
      if (!seen.has(p.id)) {
        const res = await fetchFn(`/api/phone/photo/${encodeURIComponent(p.id)}`)
        if (!res.ok) continue
        const blob = await res.blob()
        seen.add(p.id)
        taken += 1
        onFile(photoFile(blob, count + taken))
      }
      await fetchFn(`/api/phone/photo/${encodeURIComponent(p.id)}`, { method: 'DELETE' })
    } catch { /* try again next round */ }
  }
  return taken
}
