// s28: saved grade settings (meta key `gradeTable`). Bad or missing data gives the DepEd table.
import { getMeta, setMeta } from '../db/db.js'
import { cleanGradeSettings, defaultGradeSettings } from './transmute.js'

export const GRADE_KEY = 'gradeTable'
export const loadGradeSettings = async () => cleanGradeSettings(await getMeta(GRADE_KEY, null))
export const saveGradeSettings = (s) => setMeta(GRADE_KEY, cleanGradeSettings(s))
export const resetGradeSettings = () => saveGradeSettings(defaultGradeSettings())
