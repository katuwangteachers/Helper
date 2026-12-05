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
export const licenseStartTrial = () => call('/trial', 'POST', {})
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
export const FEATURE_NAMES = { unlimited_classes: 'Unlimited classes', unlimited_sheets: 'Unlimited answer sheets', consolidator: 'Consolidator', random_fill: 'Fill the raw scores at random' }
export const opensList = (info) => (Array.isArray(info?.feat) && info.feat.length < Object.keys(FEATURE_NAMES).length ? info.feat.map((f) => FEATURE_NAMES[f]).filter(Boolean) : [])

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
