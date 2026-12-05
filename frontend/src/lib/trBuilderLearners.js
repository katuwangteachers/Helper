// builder S8: what the Builder knows about the learners of a group makes the random scores more like a real class.
// A learner's standing comes from the class record (the average of the term grades that are complete) or from the teacher.
// Strong learners get more items right, and struggling ones fewer, but never always: a bad day or a good day moves anyone a little.
// Pure (no React). Only the totals of the group are made; no score is kept for a named learner.
import { computeRow, ECR_TERMS } from './ecr.js'

export const STANDINGS = ['STRONG', 'AVERAGE', 'STRUGGLING']
export const STANDING_TEXT = { STRONG: 'Strong', AVERAGE: 'Average', STRUGGLING: 'Struggling' }
const SET_Z = { STRONG: 1, AVERAGE: 0, STRUGGLING: -1 } // what a standing set by hand is worth, in standard deviations
const SLOPE = 0.9 // how much one standard deviation changes the chance of getting items right (weight = e^(SLOPE x z))
const DAY = 0.7 // size of the good day / bad day noise
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

// { learner id: average of the complete term grades (initial grade, 0..100) over every subject of the class record, or null }
export function learnerAverages({ records, learners, testsById, scoreBy, schoolYear }) {
  const out = {}
  for (const l of learners) {
    const xs = []
    for (const rec of records || []) {
      for (const t of rec.termsUsed?.length ? rec.termsUsed : ECR_TERMS) {
        const r = computeRow(rec, t, l.id, testsById, scoreBy, schoolYear)
        if (r.initial !== null && r.initial !== undefined) xs.push(r.initial)
      }
    }
    out[l.id] = xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null
  }
  return out
}

// z of each learner inside the group: -2.2..2.2 from the class record, or the fixed value of a standing set by hand, or null when nothing is known.
function zOf({ learners, averages = {}, overrides = {} }) {
  const vals = learners.map((l) => averages[l.id]).filter((v) => v !== null && v !== undefined)
  const mean = vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : 0
  const sd = Math.max(4, Math.sqrt(vals.length ? vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length : 0)) // a class that grades alike is not stretched
  const z = {}
  for (const l of learners) {
    const set = STANDINGS.includes(overrides[l.id]) ? overrides[l.id] : null
    const a = averages[l.id]
    z[l.id] = set ? SET_Z[set] : a === null || a === undefined || vals.length < 2 ? null : clamp((a - mean) / sd, -2.2, 2.2)
  }
  return z
}
export const levelOfZ = (z) => (z === null ? null : z >= 0.5 ? 'STRONG' : z <= -0.5 ? 'STRUGGLING' : 'AVERAGE')

// One row for each learner of the group, for the list the teacher sees: { id, avg, auto (from the class record or null), set (by hand or null), level (what is used or null) }.
export function standingRows({ learners, averages = {}, overrides = {} }) {
  const z = zOf({ learners, averages, overrides: {} })
  return learners.map((l) => {
    const set = STANDINGS.includes(overrides[l.id]) ? overrides[l.id] : null
    const auto = levelOfZ(z[l.id])
    return { id: l.id, avg: averages[l.id] ?? null, auto, set, level: set || auto }
  })
}
export const standingCounts = (rows) => ({ STRONG: rows.filter((r) => r.level === 'STRONG').length, AVERAGE: rows.filter((r) => r.level === 'AVERAGE').length, STRUGGLING: rows.filter((r) => r.level === 'STRUGGLING').length, unknown: rows.filter((r) => !r.level).length })

// The weights (one for each of n learners) the fill uses to decide who got an item right. A learner nobody knows anything about is a random draw, as before.
export function abilitiesFor({ learners, averages = {}, overrides = {}, n, rng = Math.random }) {
  const z = zOf({ learners, averages, overrides })
  return Array.from({ length: n }, (_, i) => {
    const l = learners[i]
    const known = l && z[l.id] !== null && z[l.id] !== undefined
    const base = known ? z[l.id] : (rng() + rng() - 1) * 1.2
    return Math.exp(SLOPE * (base + (rng() - 0.5) * DAY))
  })
}

// builder S8b: the standings also set how high the whole group scores. Without this they only changed who beats whom, so a group of mostly
// struggling learners still came out near the usual 55-70%. WORTH = the mean mastery (0..1) a learner of that standing is expected to reach.
export const WORTH = { STRONG: 0.82, AVERAGE: 0.6, STRUGGLING: 0.36 }
const UNKNOWN_WORTH = 0.55
// The mean mastery (0..1) the group should land near, from the standing used for each learner (set by hand or from the class record); null when nothing is known.
export function groupMean({ learners, averages = {}, overrides = {} }) {
  const rows = standingRows({ learners, averages, overrides })
  if (!rows.length || rows.every((r) => !r.level)) return null
  return rows.reduce((a, r) => a + (r.level ? WORTH[r.level] : UNKNOWN_WORTH), 0) / rows.length
}
