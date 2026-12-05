// Online updates (plan "update" S2): the calls to /api/update and the small rules the screens share. No React in here, so it is tested.
// The server is the judge (it will do the downloading and the checks); these helpers only decide what to SHOW.

export class UpdateError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message)
    this.name = 'UpdateError'
    this.status = status
    this.code = code
  }
}

async function call(path, method = 'GET', body) {
  let response
  try {
    response = await fetch(`/api/update${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    })
  } catch {
    throw new UpdateError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  let data = {}
  try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
  if (!response.ok) throw new UpdateError(data.error || response.statusText || 'Something went wrong.', { status: response.status, code: data.code || '' })
  return data
}

// S9 (offline schools): send the release files the teacher picked (latest.json and the zip it names). The server judges them like a download;
// the answer is the status, state 'ready' when they were good. Errors carry a code (refused, missing_file, bad_files, current, too_old, bad_download, bad_package, ...).
export async function updateLoad(files) {
  const form = new FormData()
  for (const file of files) form.append('files', file, file.name)
  let response
  try {
    response = await fetch('/api/update/load', { method: 'POST', body: form, credentials: 'same-origin' })
  } catch {
    throw new UpdateError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  let data = {}
  try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
  if (!response.ok) throw new UpdateError(data.error || response.statusText || 'Something went wrong.', { status: response.status, code: data.code || '' })
  return data
}

export const updateStatus = () => call('/status')
export const updateSetAuto = (auto) => call('/settings', 'PUT', { auto: !!auto })
// S4: auto=true is the quiet check after the app opens (the server skips it unless one is due); auto=false is "Check now".
// The answer is the status plus `result`: current | available | offline | refused | too_old | off | unconfigured | wait | skipped.
export const updateCheck = (auto = false) => call('/check', 'POST', { auto: auto === true })

// S5: start fetching the available update (this PC only). The answer is the status; poll updateStatus() for progress (0-100) until
// state is 'ready' (checked and saved, not applied yet) or 'error' (st.error is a word: no_space, download_failed, bad_download, bad_package, stage_failed).
export const updateDownload = () => call('/download', 'POST', {})

// S6a: switch to a ready WEB update, or take it back. Both are this-PC-only and answer the status plus reload: true; the screen must then
// reload the page (window.location.reload()) so the browser loads the other web files. A ready FULL update answers 409 code 'needs_restart' (S6b).
export const updateApply = () => call('/apply', 'POST', {})
export const updateRollback = () => call('/rollback', 'POST', {})

// What "Check now" should tell the teacher, as a key for lib/lang.js (S7 adds the words). Quiet checks show nothing for these results.
export const CHECK_MESSAGES = { current: 'update.upToDate', available: 'update.available', offline: 'update.offline', refused: 'update.refused', too_old: 'update.tooOld', off: 'update.off', unconfigured: 'update.offline', wait: 'update.upToDate', skipped: '' }
export const checkMessageKey = (result) => (Object.hasOwn(CHECK_MESSAGES, result) ? CHECK_MESSAGES[result] : 'update.offline')

// The version to show ("0.1.2"), or '' when the server did not give a real one (an older build has no /api/update, so About shows nothing).
export const versionText = (st) => (st && typeof st.version === 'string' && /^\d+\.\d+\.\d+$/.test(st.version) ? st.version : '')

// ---- S7: what the screens show. English text is the lang.js key (as everywhere in the app); the words below are looked up with t().
export const UPDATE_TEXT = {
  'update.upToDate': 'Katuwang is up to date.',
  'update.available': 'A new version is ready to download.',
  'update.offline': 'Could not reach the update server. Everything still works.',
  'update.refused': 'The update could not be trusted, so it was ignored.',
  'update.tooOld': 'This copy is too old to update here. Ask your seller for a new Katuwang.',
  'update.off': 'Updates are switched off on this computer.',
  'update.loaded': 'The update files are checked and ready.',
}
export const updateText = (key) => UPDATE_TEXT[key] || ''

export const ERROR_TEXT = {
  no_space: 'There is not enough free space on this computer.',
  download_failed: 'The download stopped. Check the internet and try again.',
  bad_download: 'The downloaded file did not match, so it was thrown away. Try again.',
  bad_package: 'The downloaded update was not in the right shape, so it was not used.',
  stage_failed: 'Katuwang could not save the update. Try again.',
  backup_failed: 'Katuwang could not save a copy of your data first, so nothing was changed.',
  not_installed: 'A program update can only be applied from the installed Katuwang.exe.',
  this_pc_only: 'Update Katuwang from the computer it is installed on.',
  refused: 'These files were not issued by Katuwang, or they were changed, so they were not used.',
  bad_files: 'Choose latest.json and the zip file that goes with it.',
  too_large: 'These files are too big to be a Katuwang update.',
  current: 'This copy is already up to date.',
  too_old: 'This copy is too old to update here. Ask your seller for a new Katuwang.',
  off: 'Updates are switched off on this computer.',
}
export const errorText = (word) => (Object.hasOwn(ERROR_TEXT, word) ? ERROR_TEXT[word] : 'Something went wrong with the update. Nothing was changed.')

export const LAST_APPLY_TEXT = {
  ok: 'Katuwang was updated.',
  rolled_back: 'The new version did not start properly, so Katuwang went back to the old one. Your data is safe.',
  not_applied: 'Katuwang could not switch to the new version, so nothing was changed.',
}
export const lastApplyText = (la) => (la && Object.hasOwn(LAST_APPLY_TEXT, la.result) ? LAST_APPLY_TEXT[la.result] : '')

// idle | off | current | available | downloading | ready | error
export const phaseOf = (st) => {
  if (!st) return 'idle'
  if (st.enabled === false) return 'off'
  return ['available', 'downloading', 'ready', 'error'].includes(st.state) ? st.state : 'current'
}
// The one button the card shows: download (available, or try again after an error), apply (ready), or none.
export const actionOf = (st) => {
  const p = phaseOf(st)
  if (p === 'available' || (p === 'error' && st.available)) return 'download'
  if (p === 'ready') return 'apply'
  return ''
}
// A new program (full) needs a restart; a web update only reloads the page.
export const needsRestart = (st) => !!st?.available && st.available.kind === 'full'
// The top-bar chip: nothing unless there is something to do.
export const chipPhase = (st) => (['available', 'downloading', 'ready'].includes(phaseOf(st)) ? phaseOf(st) : '')

// After a FULL apply the app closes and starts again. Wait for it: first for it to go away (or a few polls), then for /api/health to answer.
// `ask` and `sleep` are injectable for tests. Resolves {up, version}; up is false if it never came back in time.
export async function waitForRestart({ ask, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tries = 90, delay = 1000, graceTries = 6 } = {}) {
  const probe = ask || (async () => { const r = await fetch('/api/health', { cache: 'no-store' }); if (!r.ok) throw new Error('down'); return r.json() })
  let sawDown = false
  for (let i = 0; i < tries; i += 1) {
    await sleep(delay)
    try {
      const data = await probe()
      if (sawDown || i >= graceTries) return { up: true, version: typeof data?.version === 'string' ? data.version : '' }
    } catch { sawDown = true }
  }
  return { up: false, version: '' }
}
