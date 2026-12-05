// accounts A8b: the screens keep their record shapes (classes, learners, tests, scores with a `schoolYear` and a `key` array);
// the school-year API has its own shapes. These pure functions translate both ways, so no screen had to change.
// Strict server rules are met here: a learner's LRN must be 12 digits or empty, a test key is a list of {item, answer, special}.

import { composeAddress } from '../lib/school.js'
import { normalizeEthnicity } from '../lib/classes.js'

export const YEAR_STORES = ['classes', 'learners', 'tests', 'scores', 'scans']
export const isYearStore = (store) => YEAR_STORES.includes(store)
const isSampleId = (id) => typeof id === 'string' && id.startsWith('sample_')

const text = (v) => (v === null || v === undefined ? '' : String(v))

// ---- classes ----
export const toApiClass = (c) => ({ id: c.id, grade: text(c.grade), section: text(c.section), adviser: text(c.adviser) })
export function fromApiClass(a, label) {
  const out = { id: a.id, schoolYear: label, grade: a.grade, section: a.section, adviser: a.adviser }
  if (isSampleId(a.id)) out.sample = true
  if (a.locked) out.locked = true // Free plan: read-only class (T2b)
  return out
}

// ---- learners ----
// An LRN that is not 12 digits cannot be saved by the server: the learner is kept and the LRN is left empty (same as the move in A7).
export const lrnForServer = (v) => { const d = text(v).replace(/\D/g, ''); return d.length === 12 ? d : '' }
export const toApiLearner = (l) => ({
  id: l.id, lastName: text(l.lastName), firstName: text(l.firstName), middleName: text(l.middleName),
  lrn: lrnForServer(l.lrn), sex: l.sex === 'M' || l.sex === 'F' ? l.sex : '',
  ethnicity: normalizeEthnicity(l.ethnicity),
})
export function fromApiLearner(a) {
  const out = { id: a.id, classId: a.classId, lastName: a.lastName, firstName: a.firstName, middleName: a.middleName, lrn: a.lrn, sex: a.sex, ethnicity: normalizeEthnicity(a.ethnicity) }
  if (isSampleId(a.id)) out.sample = true
  return out
}

// ---- tests ----
// App: key = ['B', '', 'T', ...] (one per item, '' = not set), special = { '3': 'void' }.  Server: key = [{ item, answer, special }].
export function toApiTest(t) {
  const key = Array.isArray(t.key) ? t.key : []
  const special = t.special && typeof t.special === 'object' ? t.special : {}
  const entries = []
  const last = Math.max(key.length, ...Object.keys(special).map(Number).filter(Number.isFinite), 0)
  for (let i = 1; i <= last; i++) {
    const answer = text(key[i - 1])
    const sp = special[i] === 'void' || special[i] === 'bonus' ? special[i] : null
    if (answer || sp) entries.push({ item: i, answer, special: sp })
  }
  return {
    ...(t.id ? { id: t.id } : {}),
    classId: t.classId, title: text(t.title), subject: text(t.subject), term: text(t.term) || '1', tos: text(t.tos), sets: Number(t.sets) || 1,
    parts: (t.parts || []).map((p) => ({ id: p.id, type: p.type, count: p.count, points: p.points, choices: p.choices, tagStyle: p.tagStyle, poolSize: p.poolSize, useOnce: !!p.useOnce })),
    key: entries,
    setOrders: t.setOrders && typeof t.setOrders === 'object' ? t.setOrders : {},
    competencies: (t.competencies || []).map((c) => ({ id: c.id, name: text(c.name), code: text(c.code), level: text(c.level), items: text(c.items) })),
    customSheet: t.customSheet || null, // the answer sheet imported from another app (null removes it)
  }
}
export function fromApiTest(a, label) {
  const total = (a.parts || []).reduce((n, p) => n + (Number(p.count) || 0), 0)
  const key = Array(total).fill('')
  const special = {}
  for (const k of a.key || []) {
    if (k.item >= 1 && k.item <= total) key[k.item - 1] = k.answer || ''
    if (k.special) special[k.item] = k.special
  }
  return { id: a.id, classId: a.classId, schoolYear: label, title: a.title, subject: a.subject, term: a.term, tos: a.tos, sets: a.sets,
    parts: a.parts || [], key, special, setOrders: a.setOrders || {}, competencies: a.competencies || [], updated: a.updated,
    ...(a.customSheet ? { customSheet: a.customSheet } : {}) }
}

// ---- scores ----
export const toApiScore = (r) => ({
  set: text(r.set), score: r.score === undefined ? null : r.score, total: Number(r.total) || 0, complete: !!r.complete, status: r.status === 'check' ? 'check' : 'ok',
  pages: r.pages || {}, answers: r.answers || {},
})
export const fromApiScore = (a, label) => ({ ...a, schoolYear: label })

// ---- scans: the pictures of checked answer sheets (sheets S1). The server keeps the row as { data: ... } ----
export const fromApiScan = (a) => ({ ...(a.data && typeof a.data === 'object' ? a.data : {}), id: a.id, testId: a.testId })
export const toApiScan = (s) => { const { id, testId, ...rest } = s; return { data: rest } } // eslint-disable-line no-unused-vars

// ---- school profile (accounts A8c part 2) ----
// The screens keep ONE profile object { id: 'school', schoolName, ..., logo (a PNG data URL), teacherName, designation, schoolYear }.
// The server keeps the school in app.db (shared by every year), the logo as an image file, and the teacher in the YEAR's database.
const SCHOOL_FIELDS = ['schoolName', 'schoolId', 'division', 'district', 'schoolHead', 'schoolHeadDesignation', 'region', 'regionCode', 'province', 'provinceCode', 'city', 'cityCode', 'barangay', 'street']
// A School ID must hold a digit; text without one is not sent (the server would refuse the whole profile).
export function toApiSchool(p) {
  const out = {}
  for (const k of SCHOOL_FIELDS) out[k] = text(p[k])
  if (!/\d/.test(out.schoolId)) out.schoolId = ''
  return out
}
export const toApiTeacher = (p) => ({ teacherName: text(p.teacherName), designation: text(p.designation) })
export function fromApiSchool(a, teacher, logo, label) {
  const out = { id: 'school' }
  for (const k of SCHOOL_FIELDS) out[k] = text(a[k])
  out.address = composeAddress(out)
  out.logo = logo || ''
  out.teacherName = text(teacher?.teacherName)
  out.designation = text(teacher?.designation)
  if (label) out.schoolYear = label // with no school year yet, the screen's own default stays
  return out
}
export const schoolIsEmpty = (a, teacher) => !SCHOOL_FIELDS.some((k) => text(a[k])) && !a.hasLogo && !text(teacher?.teacherName) && !text(teacher?.designation)

// A PNG or JPEG data URL <-> bytes (the logo is sent and read as an image, not as text).
export function dataUrlToImage(url) {
  const m = /^data:(image\/png|image\/jpeg);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(url || ''))
  if (!m) return null
  const bin = atob(m[2].replace(/\s/g, ''))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return { type: m[1], bytes }
}
export function imageToDataUrl(type, buffer) {
  const bytes = new Uint8Array(buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(bin)}`
}
