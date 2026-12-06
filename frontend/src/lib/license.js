// Licence (plan "license" S5/S6): the calls to /api/license and the small rules the screens share. No React in here, so it is tested.
// The server is the judge (signature, dates, read-only rule); these helpers only decide what to SHOW.

export const REMIND_DAYS = 14 // the Home notice starts this many days before the license ends (plan S6)

export class LicenseError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message)
    this.name = 'LicenseError'
    this.status = status
    this.code = code
  }
}

async function call(path, method = 'GET', body) {
  let response
  try {
    response = await fetch(`/api/license${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    })
  } catch {
    throw new LicenseError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  let data = {}
  try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
  if (!response.ok) throw new LicenseError(data.error || response.statusText || 'Something went wrong.', { status: response.status, code: data.code || '' })
  return data
}

export const licenseStatus = () => call('')
export const licenseActivate = (code) => call('/activate', 'POST', { code })
// devlock S8: asks this program to look at the seller's signed list of moved codes (at most one request a day, silent when offline).
export const licenseRevocationCheck = () => call('/revocation', 'POST', {})
export const licenseStartTrial = () => call('/trial', 'POST', {})
export const licenseRequestGet = () => call('/request')
export const licenseRequestSave = (name, email) => call('/request', 'PUT', { name, email })
// devlock S5: the release file. Saved on the old computer, loaded on the new one so the trial and the Free sheet count are not given back. It opens nothing.
export const licenseReleaseGet = () => call('/release')
export const licenseReleaseLoad = (data) => call('/release', 'POST', data)
export const RELEASE_KIND = 'katuwang-release'
export const MAX_RELEASE_BYTES = 2000000
export const releaseFileName = (day) => `Katuwang-release-${/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? day : 'file'}.json`
export function parseRelease(text) {
  try {
    const d = JSON.parse(String(text || ''))
    return d && typeof d === 'object' && d.kind === RELEASE_KIND && d.usage && typeof d.usage === 'object' ? d : null
  } catch { return null }
}
export const licensePrice = (from, to, promo = false) => call(`/price?from=${from}&to=${to}${promo ? '&promo=1' : ''}`)

export const CHANGED_EVENT = 'katuwang:license-changed'
export const announceChange = () => globalThis.dispatchEvent?.(new Event(CHANGED_EVENT))

// The copy is on the Free plan (no working code, no trial running). Used by the first-run screen, which offers the trial, a code, or Free.
export const needsCode = (st) => !!(st && st.enforced && st.tier === 'free')

// Only the text of a code is wanted: spaces and line breaks from an email are dropped (the server does the same).
export const cleanCode = (raw) => String(raw || '').split(/\s+/).join('')
export const looksLikeCode = (raw) => /^KTW1-[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cleanCode(raw))
export const MAX_FILE_BYTES = 8192 // a .lic file is a few hundred characters; anything bigger is not one

// "2027-03-01" -> "March 1, 2027". A day without a time zone, so it never shifts.
export function dayText(iso, locale) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''))
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
}

// The status chip in the top bar (always visible, so the days left are never a surprise). Nothing while the build does not enforce licenses.
//   Premium by license: the days left, every day (school days, weekends and vacation all count; the license is a number of days from its start).
//   Premium by the 7-day trial: the trial days left. Free: "Free". tone: good | warn | bad | dim. `text` and `title` are English keys for t(), and may hold {n}.
export function chipOf(st) {
  if (!st || !st.enforced) return null
  const n = st.daysLeft
  if (st.state === 'active') {
    const text = n === 0 ? 'Ends today' : '{n} day(s) left'
    if (n <= REMIND_DAYS) return { tone: 'warn', text, title: 'Your license ends soon. Open the License page to renew.', n }
    return { tone: 'good', text, title: 'Premium. The days count every day, also on weekends and vacation. Open the License page.', n }
  }
  if (st.state === 'grace') return { tone: 'warn', text: 'License ended', title: 'Your license ended. Katuwang still works for a few days. Renew now.', n: st.graceDays + n }
  if (st.tierSource === 'trial' && st.trial) return { tone: 'good', text: 'Trial: {n} day(s) left', title: 'Free Premium trial. Open the License page to keep Premium.', n: st.trial.daysLeft }
  if (deviceProblem(st)) return { tone: 'dim', text: 'Free', title: 'Your license is not for this computer. Open the License page.', n }
  return { tone: 'dim', text: 'Free', title: 'Free plan, with limits. Open the License page to try Premium or enter a code.', n }
}

// The plan of a license as the buyer knows it (T7). `info` is the licensee from the server: plan, and for newer codes sy and periods ("2-3").
const PLAN_NAMES = { trial: 'Premium - Trial', periods: 'Premium - Terms', yearly: 'Premium - School year', monthly: 'Premium - Monthly', school: 'Premium - School (yearly)' }
export const planName = (info) => PLAN_NAMES[info?.plan] || info?.plan || ''
export const termText = (info) => {
  if (!info?.sy) return ''
  const p = /^([1-4])-([1-4])$/.exec(info.periods || '')
  return p && info.plan === 'periods' ? { text: 'School year {sy}, terms {a} to {b}', sy: info.sy, a: p[1], b: p[2] } : { text: 'School year {sy}', sy: info.sy }
}

// The features a code opens, when it opens only some (plan "features"). [] = everything, so the License page shows nothing extra.
export const FEATURE_NAMES = { unlimited_classes: 'Unlimited classes', unlimited_sheets: 'Unlimited answer sheets', consolidator: 'Consolidator', random_fill: '' } // '' = counted as a feature but never listed on the License page (not a major feature)
// random_fill is a minor feature: it still counts as one of the features (so a code with all four shows nothing), but its name is not listed on the License page.
export const HIDDEN_FEATURES = ['random_fill']
export const opensList = (info) => (Array.isArray(info?.feat) && info.feat.length < Object.keys(FEATURE_NAMES).length ? info.feat.filter((f) => !HIDDEN_FEATURES.includes(f)).map((f) => FEATURE_NAMES[f]).filter(Boolean) : [])

// The Home notice: 14 days before the end, and during the days of grace. `dismissed` is the text saved when it was closed today.
export const noticeKey = (st) => `${st?.licensee?.expires || ''}|${st?.today || ''}`
export function noticeDue(st, dismissed = '') {
  if (!st || !st.enforced || !st.licensee) return false
  const due = (st.state === 'active' && st.daysLeft <= REMIND_DAYS) || st.state === 'grace'
  return due && dismissed !== noticeKey(st)
}

// The words of the notice, plain. Returns an English key and the number for {n}.
export function noticeText(st) {
  if (st.state === 'grace') return { text: 'Your license ended on {date}. Katuwang keeps working for {n} more day(s), then it goes back to Free. Renew to keep Premium.', n: st.graceDays + st.daysLeft }
  if (st.daysLeft === 0) return { text: 'Your license ends today ({date}). Renew to keep Premium.', n: 0 }
  return { text: 'Your license ends on {date}, in {n} day(s). Renew to keep Premium.', n: st.daysLeft }
}

// ---------------------------------------------------------------- the license request card (plan "devlock" S1)
// Shown on Free, in the trial, and whenever the saved code names other computers. The server finds the Machine ID; the person types only Name and Email.
export const showRequestCard = (st) => !!(st && st.enforced && (st.tier === 'free' || st.tierSource === 'trial' || st.problem === 'wrong_device'))
export const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const validEmail = (v) => EMAIL_OK.test(String(v || '').trim())
export const cleanName = (v) => String(v || '').split(/\s+/).filter(Boolean).join(' ')
// Copy stays off until the Name is filled, the Email looks right and the Machine ID was found.
export const canCopyRequest = ({ name, email, machineId }) => !!(cleanName(name) && validEmail(email) && machineId)
// The block the buyer sends to the seller. Plain English on purpose: the seller reads it, whatever language the app is in.
export const requestText = ({ name, email, machineId, appVersion }) =>
  ['Katuwang license request', `Name: ${cleanName(name)}`, `Email: ${String(email || '').trim()}`, `Machine ID: ${machineId}`, `App version: ${appVersion || ''}`].join('\n')

// Clipboard: the browser way first; if the desktop window blocks it, select the text in a hidden box and use the older command.
export async function copyText(text, env = globalThis) {
  try {
    if (env.navigator?.clipboard?.writeText) { await env.navigator.clipboard.writeText(text); return true }
  } catch { /* blocked: fall through to the older way */ }
  try {
    const doc = env.document
    const box = doc.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.position = 'fixed'; box.style.opacity = '0'; box.style.pointerEvents = 'none'
    doc.body.appendChild(box)
    box.select()
    const ok = doc.execCommand('copy')
    doc.body.removeChild(box)
    return !!ok
  } catch { return false }
}

// ---------------------------------------------------------------- the wrong-computer messages (plan "devlock" S3)
// problem comes from the server: moved (S8) = the seller moved this code to another computer (signed revocation list); wrong_device = a genuine code made for another computer; unbound_code = an old code with no computer in it (refused, D4).
export const deviceProblem = (st) => (st && st.enforced && (st.problem === 'wrong_device' || st.problem === 'unbound_code' || st.problem === 'moved') ? st.problem : '')
export const DEVICE_NOTICE = {
  wrong_device: 'This license is for a different computer, so Katuwang is on the Free plan. Nothing was deleted. Ask your seller for a code for this computer.',
  unbound_code: 'The saved code is from an older version and is not tied to a computer, so Katuwang is on the Free plan. Nothing was deleted. Ask your seller for a new code.',
  moved: 'This license was moved to another computer, so Katuwang is on the Free plan. Nothing was deleted. If this is a mistake, ask your seller.',
}
export const deviceNoticeText = (st) => DEVICE_NOTICE[deviceProblem(st)] || ''
// The Home notice about it can be closed for the day; it is back tomorrow, because the copy is still on Free.
export const deviceNoticeKey = (st) => `${deviceProblem(st)}|${st?.today || ''}`
export const deviceNoticeDue = (st, dismissed = '') => !!deviceProblem(st) && dismissed !== deviceNoticeKey(st)
