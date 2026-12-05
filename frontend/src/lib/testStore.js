// Saves tests in the `tests` store (index byClass).
import { put, remove, getAll, newId, getMeta, setMeta } from '../db/db.js'
import { cleanTest, sortTests } from './tests.js'
import { cleanTemplates } from './testTemplates.js'

export async function listTests(schoolYear) {
  return sortTests((await getAll('tests')).filter((t) => !schoolYear || t.schoolYear === schoolYear))
}
export function saveTest(t) {
  const row = cleanTest(t)
  return put('tests', { ...row, id: row.id || newId('tst'), updated: new Date().toISOString() })
}
// Deleting a test also deletes the scores and scans saved for it (the school-year database does it with the test).
export const deleteTest = (id) => remove('tests', id)

// The term used last (the School page no longer keeps one).
export const getLastTerm = async () => (await getMeta('lastTerm')) || '1'
export const setLastTerm = (t) => setMeta('lastTerm', String(t))

// Competency bank: names and codes the teacher used before, offered as suggestions in every test.
export const getBank = async () => {
  const b = await getMeta('competencyBank')
  return Array.isArray(b) ? b : []
}
export const saveBank = (bank) => setMeta('competencyBank', bank)
export function mergeIntoBank(bank, rows) {
  const out = [...bank]
  for (const r of rows) {
    const name = (r.name || '').trim(), code = (r.code || '').trim()
    if (!name) continue
    const i = out.findIndex((b) => (code && b.code.toLowerCase() === code.toLowerCase()) || (!code && !b.code && b.name.toLowerCase() === name.toLowerCase()))
    if (i < 0) out.push({ name, code })
    else if (!out[i].name) out[i] = { ...out[i], name }
  }
  return out
}

// Test templates (see lib/testTemplates.js): the same in every school year.
export const getTemplates = async () => cleanTemplates(await getMeta('testTemplates'))
export const saveTemplates = (list) => setMeta('testTemplates', list)
