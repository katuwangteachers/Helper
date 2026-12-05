// Talks to storage for the last-backup note and the sample data (the backup file itself is lib/backupZip.js). Pure rules live in backup.js.
import { getAll, put, remove, getMeta } from '../db/db.js'
import { buildSample, sampleIds } from './backup.js'

export const LAST_BACKUP_KEY = 'lastBackup' // set by the server whenever a backup is made (backend/app/backup.py)

export const lastBackup = () => getMeta(LAST_BACKUP_KEY, '')

export async function addSample(schoolYear) {
  const s = buildSample(schoolYear)
  for (const c of s.classes) await put('classes', c)
  for (const l of s.learners) await put('learners', l)
  return s
}

export async function removeSample() {
  const data = {}
  for (const store of ['classes', 'learners', 'tests', 'scans', 'scores']) data[store] = await getAll(store)
  const ids = sampleIds(data)
  let n = 0
  for (const [store, list] of Object.entries(ids)) for (const id of list) { await remove(store, id); n++ }
  return n
}

export async function hasSample() {
  return (await getAll('classes')).some((c) => c.sample === true)
}
