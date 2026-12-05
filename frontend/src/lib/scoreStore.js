// Saves checked sheets in the `scores` store (indexes byTest, byLearner) and their pictures in the `scans` store (sheets S1).
import { put, remove, byIndex } from '../db/db.js'
import { isPic } from './sheetPics.js'

export const listScores = (testId) => byIndex('scores', 'byTest', testId)
export const saveScoreRecord = (rec) => put('scores', rec)
export const deleteScoreRecord = (id) => remove('scores', id)

// One picture row per learner and page. Listing brings every picture of the test, so only the review pop-up and the Excel export ask for it.
export const listPics = async (testId) => (await byIndex('scans', 'byTest', testId)).filter(isPic)
export const savePic = (rec) => put('scans', rec)
export const deletePic = (id) => remove('scans', id)
