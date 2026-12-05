// ecrprev S2: attendance marks of a class live in the current school year's database
// (/api/years/<id>/classes/<class>/attendance). The screen sends ONE tapped mark or ONE no-class day at a time.
import { yearRequest } from '../db/db.js'

const enc = encodeURIComponent
const put = (classId, tail, body) => yearRequest(`/classes/${enc(classId)}/attendance/${tail}`, { method: 'PUT', body: JSON.stringify(body) })

// { marks: { learnerId: { 'YYYY-MM-DD': 'A' | 'L' } }, off: { 'YYYY-MM-DD': note } } of one month ('YYYY-MM').
export async function loadAttendance(classId, month) {
  const r = (await yearRequest(`/classes/${enc(classId)}/attendance?month=${enc(month)}`)) || {}
  return { marks: r.marks || {}, off: r.off || {} }
}
// mark: 'A' absent, 'L' late, '' present (the mark is removed).
export const saveMark = (classId, learnerId, day, mark) => put(classId, 'mark', { learnerId, day, mark: mark || null })
// off true: no class on that day (its marks are removed); off false: a school day again.
export const saveOff = (classId, day, off, note = '') => put(classId, 'off', { day, off: !!off, note })

// attendance S8 (import): send what an import changes, one request at a time: first the no-class days, then the marks.
// offs: [{ day, off }], marks: [{ learnerId, day, mark }]. Stops at the first failure (the caller reloads the month).
export async function saveChanges(classId, { offs = [], marks = [] }) {
  for (const o of offs) await saveOff(classId, o.day, o.off)
  for (const m of marks) await saveMark(classId, m.learnerId, m.day, m.mark)
}
