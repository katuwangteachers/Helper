// Whole-app backup (accounts A9c): the calls to /api/backup, /api/backup/inspect and /api/backup/restore, and the small rules the Backup page shares.
// No React in here, so it is tested. The server decides and checks every file; these helpers only say things early and in plain words.

export const ZIP_EXT = '.zip'
export const ZIP_MAX_BYTES = 400 * 1024 * 1024 // same limit as the server (A9b)
export const OLD_EXTS = ['.katuwang', '.json'] // the old single-file backup: the server turns it into school-year databases (A9d)
export const PICK_ACCEPT = `${ZIP_EXT},.katuwang,.json,application/zip,application/json`

export class BackupError extends Error {
  constructor(message, { status = 0, code = '', retryAfter = 0 } = {}) {
    super(message)
    this.name = 'BackupError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

async function send(path, options = {}) {
  let response
  try {
    response = await fetch(path, { ...options, credentials: 'same-origin' })
  } catch {
    throw new BackupError('Cannot reach Katuwang. Check that it is still running.', { code: 'offline' })
  }
  if (response.status === 401 && path !== '/api/backup/restore') globalThis.dispatchEvent?.(new Event('katuwang:signed-out'))
  if (!response.ok) {
    let data = {}
    try { data = await response.json() } catch { /* an empty or non-JSON answer */ }
    throw new BackupError(data.error || response.statusText || 'Something went wrong.', {
      status: response.status, code: data.code || '', retryAfter: Number(data.retryAfter) || 0,
    })
  }
  return response
}

const pad = (n) => String(n).padStart(2, '0')
// katuwang-backup-2026-12-02-0930.zip (used only when the server sends no usable name)
export const zipFileName = (date = new Date()) =>
  `katuwang-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${ZIP_EXT}`

// The name the server suggests, but only if it is a plain file name of ours; anything else is replaced.
export function safeDownloadName(header, fallback = zipFileName()) {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(String(header || ''))
  const name = m ? m[1].trim() : ''
  return /^katuwang-backup-[A-Za-z0-9._-]{1,80}\.zip$/.test(name) ? name : fallback
}

// POST /api/backup -> the .zip, handed to the browser as a download. Resolves to the file name.
export async function downloadWholeBackup() {
  const response = await send('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  const blob = await response.blob()
  const name = safeDownloadName(response.headers?.get?.('Content-Disposition'))
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
  return name
}

const formOf = (file, extra = {}) => {
  const form = new FormData()
  form.append('file', file)
  for (const [k, v] of Object.entries(extra)) form.append(k, v)
  return form // no Content-Type: the browser adds the boundary
}

// What is inside a backup file; changes nothing.
export const inspectBackupFile = async (file) => (await send('/api/backup/inspect', { method: 'POST', body: formOf(file) })).json()
// Replaces everything (the server takes a safety copy first and asks for the sign-in password).
export const restoreBackupFile = async (file, password) =>
  (await send('/api/backup/restore', { method: 'POST', body: formOf(file, { password }) })).json()

const hasExt = (name, exts) => exts.some((e) => String(name || '').toLowerCase().endsWith(e))
// Early check of a chosen file, before anything is sent. Returns a message or null.
export function pickProblem(file) {
  if (!file) return 'Choose a backup file first.'
  if (!hasExt(file.name, [ZIP_EXT, ...OLD_EXTS])) return 'This is not a Katuwang backup. A backup file ends with .zip (or .katuwang for an old one).'
  if (file.size > ZIP_MAX_BYTES) return 'This file is too big to be a Katuwang backup.'
  if (file.size === 0) return 'This file is empty.'
  return null
}

// Rows for the table in the restore pop-up and the totals line.
export const yearRows = (info) => (Array.isArray(info?.years) ? info.years : []).map((y) => ({
  label: String(y.label), archived: y.status === 'archived', classes: Number(y.classes) || 0, learners: Number(y.learners) || 0, tests: Number(y.tests) || 0,
}))
export const totalsOf = (info) => yearRows(info).reduce((a, y) => ({ classes: a.classes + y.classes, learners: a.learners + y.learners, tests: a.tests + y.tests }), { classes: 0, learners: 0, tests: 0 })

// An old-style file: what the move fixed or left out, for the pop-up. At most `limit` lines are shown.
export const isOldFormat = (info) => info?.oldFormat === true
export function oldNotes(info, limit = 30) {
  const all = Array.isArray(info?.problems) ? info.problems.map(String) : []
  return { shown: all.slice(0, limit), more: Math.max(0, all.length - limit) + (Number(info?.moreProblems) || 0) }
}
