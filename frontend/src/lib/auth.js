// Sign-in (plan "accounts", A3): the calls to /api/auth/*, the same password rules the server uses (so the screen can tell you before
// you press the button; the server still decides), and the small helpers the sign-in screens share. No React in here, so it is tested.

export const FACTORY_USERNAME = 'katuwang'
export const FACTORY_PASSWORD = 'katuwang'
export const MIN_PASSWORD = 8
export const MAX_PASSWORD = 128
export const MAX_HINT = 120
export const USERNAME_RE = /^[A-Za-z0-9._-]{3,40}$/
// Same short list as backend/app/auth.py WEAK.
export const WEAK = ['password', '12345678', '123456789', 'qwertyui', 'iloveyou', 'katuwang1', 'katuwang123', 'password1', '11111111', '00000000']

export class AuthError extends Error {
  constructor(message, { status = 0, code = '', hint = '', retryAfter = 0 } = {}) {
    super(message)
    this.name = 'AuthError'
    this.status = status
    this.code = code
    this.hint = hint
    this.retryAfter = retryAfter
  }
}

async function call(path, method = 'GET', body) {
  let response
  try {
    response = await fetch(`/api/auth/${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    })
  } catch {
    throw new AuthError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  let data = {}
  try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
  if (!response.ok) {
    throw new AuthError(data.error || response.statusText || 'Something went wrong.', {
      status: response.status, code: data.code || '', hint: data.hint || '', retryAfter: Number(data.retryAfter) || 0,
    })
  }
  return data
}

export const authMe = () => call('me')
export const authLogin = (username, password) => call('login', 'POST', { username, password })
export const authLogout = () => call('logout', 'POST', {})
export const authSetup = (body) => call('setup', 'POST', body)
export const authPassword = (body) => call('password', 'POST', body)
export const authRecover = (body) => call('recover', 'POST', body)
export const authReset = (body) => call('reset-login', 'POST', body)

// ---------------------------------------------------------------- rules (mirror of the server; the server is the judge)
export function usernameProblem(username) {
  const u = String(username || '').trim()
  if (!USERNAME_RE.test(u)) return 'Use 3 to 40 letters, numbers, dots, dashes or underscores for the username.'
  if (u.toLowerCase() === FACTORY_USERNAME) return 'Choose a username other than the factory one.'
  return null
}

export function passwordProblem(password, username = '') {
  const p = String(password ?? '')
  if (p.length < MIN_PASSWORD || p.length > MAX_PASSWORD) return `Use ${MIN_PASSWORD} to ${MAX_PASSWORD} characters for the password.`
  const low = p.toLowerCase()
  if (low === FACTORY_PASSWORD) return 'Choose a password other than the factory one.'
  if (low === String(username).toLowerCase() || WEAK.includes(low)) return 'That password is too easy to guess.'
  if (new Set(p).size < 3) return 'That password is too easy to guess.'
  return null
}

export function hintProblem(hint, password, username = '') {
  const h = String(hint ?? '').trim()
  if (h.length > MAX_HINT) return `The hint can be up to ${MAX_HINT} characters.`
  const low = h.toLowerCase()
  if (low && ((password && low.includes(String(password).toLowerCase())) || (username && low.includes(String(username).toLowerCase())))) {
    return 'The hint must not contain the password or the username. Anyone can read it.'
  }
  return null
}

// The live checklist under the new-password box: [{ id, ok, text }]. Texts are English keys (the screen translates them).
export function passwordChecks(password, username = '') {
  const p = String(password ?? '')
  const low = p.toLowerCase()
  const lengthOk = p.length >= MIN_PASSWORD && p.length <= MAX_PASSWORD
  const easy = p !== '' && (low === FACTORY_PASSWORD || low === String(username).toLowerCase() || WEAK.includes(low) || new Set(p).size < 3)
  return [
    { id: 'length', ok: lengthOk, text: `${MIN_PASSWORD} to ${MAX_PASSWORD} characters` },
    { id: 'easy', ok: p !== '' && !easy, text: 'Not the factory password, the username or a common one' },
  ]
}

// A recovery code is 16 letters and numbers, shown as four groups. Accepts what the server sends or what a person types.
export const recoveryRaw = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
export const groupCode = (text) => (recoveryRaw(text).match(/.{1,4}/g) || []).join('-')

// "30 s", "1 min", "1 min 5 s": how long the sign-in is paused.
export function formatWait(seconds) {
  const s = Math.max(0, Math.ceil(Number(seconds) || 0))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60), r = s % 60
  return r ? `${m} min ${r} s` : `${m} min`
}

// ---------------------------------------------------------------- per-device choices: language and theme (the sign-in screen needs them before the data can be read), and the side panel, the page and the report tab (per device, not shared)
const PREF = { lang: 'katuwang.lang', theme: 'katuwang.theme', sidebar: 'katuwang.sidebar', step: 'katuwang.step', reportTab: 'katuwang.reportTab', savedView: 'katuwang.savedView', licenseNote: 'katuwang.licenseNote', dongMode: 'katuwang.dongMode', dongHidden: 'katuwang.dongHidden' }
export const readPref = (name) => { try { return globalThis.localStorage?.getItem(PREF[name]) || null } catch { return null } }
export const writePref = (name, value) => { try { globalThis.localStorage?.setItem(PREF[name], value) } catch { /* private mode */ } }

export const SIGNED_OUT_EVENT = 'katuwang:signed-out'

// ---------------------------------------------------------------- idle lock
// What the gate should do on each check: 'lock' (no use for idleMinutes), 'beat' (someone is working and the last call to the server
// was a minute ago: tell it, so its own idle timer does not run out), or 'none'.
export const BEAT_MS = 60 * 1000
export function idleAction({ now, lastUse, lastBeat, idleMinutes }) {
  const limit = (Number(idleMinutes) > 0 ? Number(idleMinutes) : 30) * 60 * 1000
  if (now - lastUse >= limit) return 'lock'
  if (now - lastBeat >= BEAT_MS && now - lastUse < BEAT_MS) return 'beat'
  return 'none'
}
