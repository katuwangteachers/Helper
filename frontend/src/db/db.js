import { readPref, writePref } from '../lib/auth.js'
import { ReadOnlyError } from '../lib/readOnly.js'
import { toApiSchool, toApiTeacher, fromApiSchool, schoolIsEmpty, dataUrlToImage, imageToDataUrl } from './yearMap.js'
import { isYearStore, toApiClass, fromApiClass, toApiLearner, fromApiLearner, toApiTest, fromApiTest, toApiScore, fromApiScore, fromApiScan, toApiScan } from './yearMap.js'

// SQLite on the server is the only database: the school years in their own files, the settings and the school in app.db. The browser keeps
// only this device's own choices (language, theme, side panel, page, report tab). Backups are made by the server (backend/app/backup.py).
// (The old browser-database move and the generic database routes were removed in accounts A8c part 3; the server moves the old single database once, A7.)

// store name -> indexes [name, keyPath]
export const STORES = {
  meta: [],
  profile: [],
  classes: [['byYear', 'schoolYear']],
  learners: [['byClass', 'classId']],
  tests: [['byClass', 'classId']],
  scans: [['byTest', 'testId']],
  scores: [['byTest', 'testId'], ['byLearner', 'learnerId']],
}

export const newId = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

function assertStore(store) {
  if (!Object.hasOwn(STORES, store)) throw new TypeError(`Unknown database store: ${store}`)
}

function indexExists(store, index) {
  return STORES[store].some(([name]) => name === index)
}

async function request(path, options = {}, allowNotFound = false) {
  const headers = { ...options.headers }
  if (options.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  const response = await fetch(path, { ...options, headers })
  if (response.status === 401) globalThis.dispatchEvent?.(new Event('katuwang:signed-out')) // the session ended: the app shows the sign-in screen (accounts A3)
  if (allowNotFound && response.status === 404) return undefined
  if (!response.ok) {
    const body = await response.text()
    let message = body || response.statusText
    try {
      const parsed = JSON.parse(body)
      if (parsed.error) message = parsed.error
    } catch {
      // Keep the response text when the server did not return JSON.
    }
    if (response.status === 402) { // the license leaves the app read-only (plan "license" S5): say the server's own words, and let the chip refresh
      globalThis.dispatchEvent?.(new Event('katuwang:license-changed'))
      throw new Error(message)
    }
    throw new Error(`Database request failed (${response.status}): ${message}`)
  }
  if (response.status === 204) return undefined
  return response.json()
}

// ---------------------------------------------------------------- school-year stores (accounts A8b)
// classes, learners, tests, scores and scans live in the database of the CURRENT school year. The screens still call
// put / get / getAll / remove / byIndex with the old store names; this section sends those calls to /api/years/<id>/... and
// translates the records (db/yearMap.js). The profile and the settings are in app.db (see below).
let year = null // { id, label, readOnly }
export function setYear(y) { year = y && Number.isInteger(y.id) ? { id: y.id, label: String(y.label), readOnly: !!y.readOnly } : null }
// A write to an archived year is stopped here with a clear message, before it is sent (the server refuses it too).
const assertWritable = (y) => { if (y?.readOnly) throw new ReadOnlyError() }
export const currentYearLabel = () => (year ? year.label : '')

async function yearNow() {
  if (!year) {
    const state = await request('/api/years')
    const cur = (state.years || []).find((y) => y.id === state.currentId)
    if (!cur) throw new Error('There is no school year database yet. Create one on the School page.')
    setYear(cur)
  }
  return year
}
const yp = async (tail) => `/api/years/${(await yearNow()).id}${tail}`
const enc = encodeURIComponent
// For lib/ecrStore.js: the current year's id, and a call under /api/years/<id> (a 404 may answer undefined).
export const yearId = async () => (await yearNow()).id
export const yearRequest = async (tail, options = {}, allowNotFound = false) => {
  const y = await yearNow()
  if (options.method && options.method !== 'GET') assertWritable(y)
  return request(`/api/years/${y.id}${tail}`, options, allowNotFound)
}

// ---------------------------------------------------------------- `meta` keys that moved (accounts A8c)
// "Last used" choices belong to ONE school year: they go to its `pref` table. The side panel, page and report tab belong to THIS device: they go to the
// browser (like the language and the theme). The settings go to app.db (`/api/settings`). Any other key would still use the old route.
const PREF_KEYS = new Set(['lastTerm', 'printTest', 'classId', 'ecrLast', 'resultsSaved', 'resultsBuilds', 'attSetup', 'attStatus', 'consolFiles'])
const BROWSER_KEYS = new Set(['theme', 'sidebar', 'step', 'reportTab', 'savedView'])
const SETTING_KEYS = new Set(['lang', 'passPct', 'mySubjects', 'gradeTable', 'competencyBank', 'reportPaper', 'trHead', 'printSettings', 'lastBackup', 'testTemplates', 'legalAccepted', 'pickerLists']) // app.db `setting`: the same for every school year
// One Test Result build per key (builder): only the ids the Builder itself makes. These are `pref` keys too.
const BUILD_KEY = /^resultsBuild(?:Comps)?_bld_[a-z0-9]{1,30}$/
// The Consolidator keeps the reports of one imported file in `consol_<file id>_<n>` (lib/consolidateStore.js).
const CONSOL_KEY = /^consol_[a-z0-9]{1,30}_\d{1,3}$/
const isPref = (id) => PREF_KEYS.has(id) || BUILD_KEY.test(id) || CONSOL_KEY.test(id)
const knownMeta = (id) => typeof id === 'string' && (isPref(id) || BROWSER_KEYS.has(id) || SETTING_KEYS.has(id))
function assertMeta(id) { if (!knownMeta(id)) throw new TypeError(`Unknown setting: ${String(id)}`) } // a key is never made up from request text; a new one needs a code change on both sides
// Every saved setting of this computer and of the current year as rows, for the backup file.
async function metaAll() {
  const rows = Object.entries(await request('/api/settings')).map(([id, value]) => ({ id, value }))
  const y = await yearOrNone()
  if (y) rows.push(...Object.entries(await request(`/api/years/${y.id}/pref`)).map(([id, value]) => ({ id, value })))
  return rows
}
async function metaGet(id) {
  if (BROWSER_KEYS.has(id)) { const v = readPref(id); return v === null ? undefined : { id, value: v } }
  const all = SETTING_KEYS.has(id) ? await request('/api/settings') : await request(await yp('/pref'))
  return Object.hasOwn(all, id) ? { id, value: all[id] } : undefined
}
async function metaPut(id, value) {
  if (BROWSER_KEYS.has(id)) { writePref(id, String(value)); return }
  if (isPref(id)) assertWritable(await yearNow())
  const path = SETTING_KEYS.has(id) ? `/api/settings/${enc(id)}` : await yp(`/pref/${enc(id)}`)
  await request(path, { method: 'PUT', body: JSON.stringify({ value }) })
}
async function metaRemove(id) {
  if (BROWSER_KEYS.has(id)) { writePref(id, ''); return }
  if (isPref(id)) assertWritable(await yearNow())
  await request(SETTING_KEYS.has(id) ? `/api/settings/${enc(id)}` : await yp(`/pref/${enc(id)}`), { method: 'DELETE' })
}

// ---------------------------------------------------------------- the school profile (accounts A8c part 2)
// `profile` / 'school' is split: school -> /api/school (app.db), logo -> /api/school/logo (an image), teacher name and designation -> the current year.
// What was sent last is remembered, so a keystroke that changes only the name does not upload the logo again.
let sentLogo = null // the logo (data URL) the server holds, or null when not known yet
const sentTeacher = new Map() // year id -> JSON of the teacher last sent or read
async function readLogo() {
  const response = await fetch('/api/school/logo')
  if (response.status === 401) globalThis.dispatchEvent?.(new Event('katuwang:signed-out'))
  if (!response.ok) return ''
  return imageToDataUrl(response.headers?.get?.('content-type') || 'image/png', await response.arrayBuffer())
}
const yearOrNone = async () => { try { return await yearNow() } catch { return null } } // on a first start there is no school year yet; the school itself can still be read and saved
async function profileGet() {
  const y = await yearOrNone()
  const [school, teacher] = await Promise.all([request('/api/school'), y ? request(`/api/years/${y.id}/teacher`, {}, true) : undefined])
  if (schoolIsEmpty(school, teacher)) { sentLogo = ''; if (y) sentTeacher.set(y.id, JSON.stringify(toApiTeacher({}))); return undefined }
  const logo = school.hasLogo ? await readLogo() : ''
  sentLogo = logo
  if (y) sentTeacher.set(y.id, JSON.stringify(toApiTeacher(teacher || {})))
  return fromApiSchool(school, teacher, logo, y ? y.label : '')
}
async function profilePut(p) {
  const y = await yearOrNone()
  await request('/api/school', { method: 'PUT', body: JSON.stringify(toApiSchool(p)) })
  const logo = typeof p.logo === 'string' ? p.logo : ''
  if (logo !== sentLogo) {
    const image = dataUrlToImage(logo)
    if (image) await request('/api/school/logo', { method: 'PUT', headers: { 'Content-Type': image.type }, body: image.bytes })
    else await request('/api/school/logo', { method: 'DELETE' })
    sentLogo = logo
  }
  const teacher = toApiTeacher(p)
  if (y && sentTeacher.get(y.id) !== JSON.stringify(teacher)) {
    try { await request(`/api/years/${y.id}/teacher`, { method: 'PUT', body: JSON.stringify(teacher) }) } catch (e) { if (!/\(409\)/.test(String(e.message))) throw e } // an archived year keeps its teacher
    sentTeacher.set(y.id, JSON.stringify(teacher))
  }
}

// A year given by label (reading only): the current one, or another that has a database.
async function yearOfLabel(label) {
  const cur = await yearNow()
  if (!label || label === cur.label) return cur
  const state = await request('/api/years')
  const other = (state.years || []).find((y) => y.label === label)
  return other ? { id: other.id, label: other.label } : null
}

async function classRows(y) { return (await request(`/api/years/${y.id}/classes`)).map((c) => fromApiClass(c, y.label)) }
async function learnersOf(y, classId) { return ((await request(`/api/years/${y.id}/classes/${enc(classId)}/learners`, {}, true)) || []).map(fromApiLearner) }
async function testRows(y, classId) {
  const list = await request(`/api/years/${y.id}/tests${classId ? `?classId=${enc(classId)}` : ''}`)
  const full = await Promise.all(list.map((t) => request(`/api/years/${y.id}/tests/${enc(t.id)}`, {}, true)))
  return full.filter(Boolean).map((t) => fromApiTest(t, y.label))
}
async function scoreRows(y, testId) { return ((await request(`/api/years/${y.id}/tests/${enc(testId)}/scores`, {}, true)) || []).map((a) => fromApiScore(a, y.label)) }
async function scanRows(y, testId) { return ((await request(`/api/years/${y.id}/tests/${enc(testId)}/scans`, {}, true)) || []).map(fromApiScan) }

async function yearGetAll(store) {
  const y = await yearNow()
  if (store === 'classes') return classRows(y)
  if (store === 'learners') return (await Promise.all((await classRows(y)).map((c) => learnersOf(y, c.id)))).flat()
  if (store === 'tests') return testRows(y)
  const tests = await request(`/api/years/${y.id}/tests`)
  const per = await Promise.all(tests.map((t) => (store === 'scores' ? scoreRows(y, t.id) : scanRows(y, t.id))))
  return per.flat()
}

// Create or replace: try the edit route, and when the record is not there yet, create it. (The server never overwrites by accident.)
async function yearPut(store, obj) {
  const y = await yearNow()
  assertWritable(y)
  const base = `/api/years/${y.id}`
  const send = (path, method, body) => request(path, { method, body: JSON.stringify(body) }, method === 'PUT') // only an edit may answer "not there yet"; a create that finds no parent must fail loudly
  if (store === 'classes') {
    const body = toApiClass(obj)
    if ((await send(`${base}/classes/${enc(obj.id)}`, 'PUT', body)) === undefined) await send(`${base}/classes`, 'POST', body)
  } else if (store === 'learners') {
    const body = toApiLearner(obj)
    if ((await send(`${base}/learners/${enc(obj.id)}`, 'PUT', body)) === undefined) await send(`${base}/classes/${enc(obj.classId)}/learners`, 'POST', body)
  } else if (store === 'tests') {
    const body = toApiTest(obj)
    if ((await send(`${base}/tests/${enc(obj.id)}`, 'PUT', body)) === undefined) await send(`${base}/tests`, 'POST', body)
  } else if (store === 'scores') {
    await send(`${base}/tests/${enc(obj.testId)}/scores/${enc(obj.learnerId)}`, 'PUT', toApiScore(obj))
  } else if (store === 'scans') {
    await send(`${base}/tests/${enc(obj.testId)}/scans/${enc(obj.id)}`, 'PUT', toApiScan(obj))
  }
  return obj
}

async function yearRemove(store, id) {
  const y = await yearNow()
  assertWritable(y)
  const base = `/api/years/${y.id}`
  const del = (path) => request(path, { method: 'DELETE' }, true)
  if (store === 'classes') await del(`${base}/classes/${enc(id)}`)
  else if (store === 'learners') await del(`${base}/learners/${enc(id)}`)
  else if (store === 'tests') await del(`${base}/tests/${enc(id)}`)
  else {
    const row = (await yearGetAll(store)).find((r) => r.id === id) // the server deletes a score or scan by test (and learner), so find it first
    if (!row) return
    await del(store === 'scores' ? `${base}/tests/${enc(row.testId)}/scores/${enc(row.learnerId)}` : `${base}/tests/${enc(row.testId)}/scans/${enc(row.id)}`)
  }
}

async function yearByIndex(store, index, value) {
  if (store === 'classes' && index === 'byYear') { const y = await yearOfLabel(value); return y ? classRows(y) : [] }
  const y = await yearNow()
  if (store === 'learners' && index === 'byClass') return learnersOf(y, value)
  if (store === 'tests' && index === 'byClass') return testRows(y, value)
  if (store === 'scores' && index === 'byTest') return scoreRows(y, value)
  if (store === 'scans' && index === 'byTest') return scanRows(y, value)
  if (store === 'scores' && index === 'byLearner') return (await yearGetAll('scores')).filter((r) => r.learnerId === value)
  throw new TypeError(`Unknown index ${index} for store ${store}.`)
}

export async function put(store, obj) {
  assertStore(store)
  if (!obj || typeof obj.id !== 'string' || !obj.id) {
    throw new TypeError('Database records must have a non-empty string id.')
  }
  if (isYearStore(store)) return yearPut(store, obj)
  if (store === 'profile' && obj.id === 'school') { await profilePut(obj); return obj }
  if (store === 'meta') { assertMeta(obj.id); await metaPut(obj.id, obj.value); return obj }
  throw new TypeError(`Unknown record ${obj.id} in ${store}.`)
}

export async function get(store, id) {
  assertStore(store)
  if (isYearStore(store)) {
    if (store === 'tests') { const y = await yearNow(); const t = await request(`/api/years/${y.id}/tests/${enc(id)}`, {}, true); return t ? fromApiTest(t, y.label) : undefined }
    return (await yearGetAll(store)).find((r) => r.id === id)
  }
  if (store === 'profile' && id === 'school') return profileGet()
  if (store === 'meta') { assertMeta(id); return metaGet(id) }
  return undefined
}

export async function getAll(store) {
  assertStore(store)
  if (isYearStore(store)) return yearGetAll(store)
  if (store === 'profile') { const p = await profileGet(); return p ? [p] : [] }
  return metaAll()
}

export async function remove(store, id) {
  assertStore(store)
  if (isYearStore(store)) return yearRemove(store, id)
  if (store === 'meta') { assertMeta(id); return metaRemove(id) }
  throw new TypeError(`Removing ${String(id)} from ${store} is not supported.`)
}

export async function clear(store) {
  assertStore(store)
  if (store === 'classes') { for (const c of await yearGetAll('classes')) await yearRemove('classes', c.id); return }
  throw new TypeError(`Clearing ${store} is not supported; delete the classes or tests instead.`)
}

export async function byIndex(store, index, value) {
  assertStore(store)
  if (!indexExists(store, index)) throw new TypeError(`Unknown index ${index} for store ${store}.`)
  return yearByIndex(store, index, value)
}

// meta helpers: tiny key/value settings
export const getMeta = async (key, fallback = null) => {
  const row = await get('meta', key)
  return row ? row.value : fallback
}
export const setMeta = (key, value) => put('meta', { id: key, value })
