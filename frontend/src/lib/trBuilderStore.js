// builder S1: the builds are kept in the school year's database. One setting per build (small), and one list of their names.
import { getMeta, setMeta, remove } from '../db/db.js'
import { cleanBuild, newBuildId, packBuild, unpackBuild } from './trBuilder.js'

export const BUILDS_KEY = 'resultsBuilds'
export const BUILD_CAP = 30
const keyOf = (id) => `resultsBuild_${id}`
const compsKeyOf = (id) => `resultsBuildComps_${id}` // the competencies have their own setting: both stay under the server's size limit
const drop = async (id) => { await remove('meta', keyOf(id)).catch(() => {}); await remove('meta', compsKeyOf(id)).catch(() => {}) }

export async function listBuilds() { const v = await getMeta(BUILDS_KEY); return Array.isArray(v) ? v.filter((x) => x && x.id) : [] }
export async function loadBuild(id) { const v = await getMeta(keyOf(id)); return v ? { ...cleanBuild({ ...unpackBuild(v), competencies: await getMeta(compsKeyOf(id)) }), id } : null }
export async function saveBuild(build, now = new Date()) {
  const b = cleanBuild(build)
  const id = b.id || newBuildId()
  const name = b.name || 'Untitled'
  const { competencies, ...rest } = b
  await setMeta(compsKeyOf(id), competencies) // first: if the list is too long, nothing else changes
  await setMeta(keyOf(id), packBuild({ ...rest, id, name }))
  const all = [{ id, name, at: now.toISOString() }, ...(await listBuilds()).filter((x) => x.id !== id)]
  const list = all.slice(0, BUILD_CAP)
  await setMeta(BUILDS_KEY, list)
  for (const old of all.slice(BUILD_CAP)) await drop(old.id) // the oldest build leaves with its data
  return { build: { ...b, id, name }, list }
}
export async function deleteBuild(id) {
  const list = (await listBuilds()).filter((x) => x.id !== id)
  await setMeta(BUILDS_KEY, list)
  await drop(id)
  return list
}
