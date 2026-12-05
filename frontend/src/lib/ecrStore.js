// accounts A8c: class records and descriptive records live in the current school year's database
// (/api/years/<id>/classes/<class>/ecr and /desc). The screens keep their record shapes and keep saving the whole record; this file finds the
// record's server id (by class and subject), and sends ONE typed score or tapped level when that is all that changed.
import { yearId, yearRequest, getMeta, setMeta } from '../db/db.js'
import { subjectSlug } from './ecr.js'
import { toApiEcr, toApiDesc, oneCellChange, oneMarkChange } from './ecrDiff.js'

const enc = encodeURIComponent
const KINDS = {
  ecr: { toApi: toApiEcr, change: oneCellChange, part: 'cell' },
  desc: { toApi: toApiDesc, change: oneMarkChange, part: 'mark' },
}
const known = new Map() // `${year}|${kind}|${class}|${subject slug}` -> { id, sent } (what the server holds, in the screen's shape)
const keyOf = (year, kind, classId, subject) => `${year}|${kind}|${classId}|${subjectSlug(subject)}`

async function load(kind, classId) {
  const year = await yearId()
  const rows = (await yearRequest(`/classes/${enc(classId)}/${kind}`, {}, true)) || []
  for (const row of rows) known.set(keyOf(year, kind, classId, row.subject), { id: row.id, sent: KINDS[kind].toApi(row) })
  return rows
}

async function save(kind, rec) {
  const { toApi, change, part } = KINDS[kind]
  const year = await yearId()
  const key = keyOf(year, kind, rec.classId, rec.subject)
  if (!known.has(key)) await load(kind, rec.classId)
  const body = toApi(rec)
  const path = `/classes/${enc(rec.classId)}/${kind}`
  const have = known.get(key)
  const send = (tail, method, payload) => yearRequest(tail, { method, body: JSON.stringify(payload) }, method === 'PUT')
  if (have) {
    const one = change(have.sent, body)
    if (one) {
      if ((await send(`${path}/${enc(have.id)}/${part}`, 'PUT', one)) !== undefined) { known.set(key, { id: have.id, sent: body }); return rec }
    } else if ((await send(`${path}/${enc(have.id)}`, 'PUT', body)) !== undefined) { known.set(key, { id: have.id, sent: body }); return rec }
  }
  const made = await send(path, 'POST', body) // a new subject, or one the server no longer has
  known.set(key, { id: made.id, sent: body })
  return rec
}

export const listRecords = (classId) => load('ecr', classId)
export const saveRecord = (rec) => save('ecr', rec)
// Removes one saved class record (the server also removes its columns and scores, which are none when the record is empty).
export async function deleteRecord(classId, subject) {
  const year = await yearId()
  const key = keyOf(year, 'ecr', classId, subject)
  if (!known.has(key)) await load('ecr', classId)
  const have = known.get(key)
  if (!have) return
  await yearRequest(`/classes/${enc(classId)}/ecr/${enc(have.id)}`, { method: 'DELETE' })
  known.delete(key)
}
export const listDescs = (classId) => load('desc', classId)
export async function getDesc(classId, subject) {
  const slug = subjectSlug(subject)
  return (await load('desc', classId)).find((d) => subjectSlug(d.subject) === slug) || null
}
export const saveDesc = (rec) => save('desc', rec)

// "Last used" choices (class and subject on the Class record page): kept in the year's `pref` table by db.js.
export const getLast = async () => (await getMeta('ecrLast', null)) || { classId: '', subjects: {} }
export const setLast = (v) => setMeta('ecrLast', v)
// Deleting a class (or a learner, or a test) removes its records in the database itself; nothing to do here.
