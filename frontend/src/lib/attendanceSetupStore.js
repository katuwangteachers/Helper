// attset S1: the attendance settings and the learners' status are saved in the school year's `pref` table (keys attSetup, attStatus).
import { getMeta, setMeta } from '../db/db.js'
import { cleanSetup, cleanStatusMap } from './attendanceSetup.js'

export async function loadSetup(label) {
  const [setup, status] = await Promise.all([getMeta('attSetup', null), getMeta('attStatus', null)])
  return { setup: cleanSetup(setup, label), status: cleanStatusMap(status) }
}
export const saveSetup = (setup) => setMeta('attSetup', setup)
// One learner at a time: s = { kind, date, reason } or null to clear. Returns the new map.
export async function saveStatus(map, learnerId, s) {
  const next = { ...map }
  if (s) next[learnerId] = s; else delete next[learnerId]
  await setMeta('attStatus', next)
  return next
}
