// The test the teacher is working on, shared by every step of the Test Checker (Test, Print, Check, Results and the reports).
// Kept under the old 'printTest' key so nothing saved earlier is lost. Written only when it changes.
import { getMeta, setMeta } from '../db/db.js'

let cache
export const getCurrentTest = async () => {
  if (cache === undefined) cache = String((await getMeta('printTest')) || '')
  return cache
}
export const setCurrentTest = (id) => {
  if (!id || id === cache) return
  cache = id
  setMeta('printTest', id).catch(() => {})
}
// The remembered test if it is in the list, else `fallback`.
export const pickCurrent = (tests, last, fallback) => (tests.some((x) => x.id === last) ? last : fallback)
