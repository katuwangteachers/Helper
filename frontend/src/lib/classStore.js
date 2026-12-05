// Saves classes and learners in IndexedDB (stores `classes` and `learners`).
import { put, remove, byIndex, getAll, newId } from '../db/db.js'
import { cleanClass, cleanLearner, sortClasses } from './classes.js'

export async function listClasses(schoolYear) {
  return sortClasses(await byIndex('classes', 'byYear', schoolYear))
}
export const listAllLearners = () => getAll('learners')

export function saveClass(c) {
  const row = cleanClass(c)
  return put('classes', { ...row, id: row.id || newId('cls') })
}

// Deletes the class. The school-year database removes its learners, tests, scores, scans and class records with it (foreign keys, one transaction).
export const deleteClass = (id) => remove('classes', id)

export function saveLearner(l) {
  const row = cleanLearner(l)
  return put('learners', { ...row, id: row.id || newId('lrn') })
}
export const deleteLearner = (id) => remove('learners', id)

export async function addLearners(classId, rows) {
  const saved = []
  for (const r of rows) {
    saved.push(await saveLearner({ id: '', classId, lastName: r.lastName, firstName: r.firstName, middleName: r.middleName, lrn: r.lrn, sex: r.sex, ethnicity: r.ethnicity || '' }))
  }
  return saved
}
