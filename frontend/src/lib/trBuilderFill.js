// builder S3: the teacher sets a level (Not mastered, Nearly mastered, Mastered) for each item row, and the Builder fills the raw scores at random to fit.
// Pure (no React). The scores are made from a real picture of the class: every item is given to e learners, chosen by ability, so each learner's score is
// the number of items he or she got right. That makes Score x Freq. add up to the total of Correct, always, and each row lands in the level that was set.
import { interpretation } from './trSheet.js'
import { mergedCompetencies } from './tests.js'
import { competencyTest } from './trBuilder.js'
import { hardCountOf } from './trCompetency.js'

export const LEVELS = ['NOT MASTERED', 'NEARLY MASTERED', 'MASTERED']
export const LEVEL_TEXT = { 'NOT MASTERED': 'Not mastered', 'NEARLY MASTERED': 'Nearly mastered', 'MASTERED': 'Mastered' }
const r2 = (x) => Math.round(x * 100) / 100

// The Correct numbers (0..n) that give `level` for a group of n learners, by the same rule as the table.
export const countsFor = (level, n) => {
  const out = []
  for (let e = 0; e <= n; e++) if (interpretation(r2((e / n) * 100)) === level) out.push(e)
  return out
}
// the number nearest to the middle of the level when the group is too small to hit it exactly (a group of 1 has only 0% and 100%)
const MID = { 'NOT MASTERED': 25, 'NEARLY MASTERED': 62, 'MASTERED': 88 }
const nearest = (level, n) => Math.max(0, Math.min(n, Math.round((MID[level] / 100) * n)))

// hp = highest possible score, n = learners of the group, marks = { item: level }, correct = { item: typed Correct } (kept for an item with no level set).
// Items with neither a level nor a Correct get a level at random. Returns { freq, correct } or null when there are no learners.
// abilities = one weight for each learner (trBuilderLearners.js): a learner with a bigger weight gets more items right. Without it every learner has a random one.
// mean = the mean mastery (0..1) the learners' standings ask for (trBuilderLearners.js groupMean); rows with no level and no typed Correct aim at it.
export function fillGroup({ hp, n, marks = {}, correct = {}, rng = Math.random, plan = null, abilities = null, mean = null }) {
  if (!(n > 0) || !(hp > 0)) return null
  if (!plan) return fillGroupOnce({ hp, n, marks, correct, rng, abilities, mean })
  return retryRanked(() => fillGroupOnce({ hp, n, marks, correct, rng, plan, abilities, mean }), plan)
}
function fillGroupOnce({ hp, n, marks, correct, rng, plan = null, abilities = null, mean = null }) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]
  const e = {}
  for (let i = 1; i <= hp; i++) {
    const level = LEVELS.includes(marks[i]) ? marks[i] : null
    if (!level && correct[i] !== undefined && correct[i] !== '') { e[i] = Math.min(n, Number(correct[i]) || 0); continue }
    if (!level && plan) { e[i] = fromTarget(plan, i, n, rng); continue } // no level: follow the competency ranking
    if (!level && mean !== null && mean !== undefined) { e[i] = binomial(n, clamp(mean + (rng() - 0.5) * 0.3, 0.03, 0.97), rng); continue } // no level, no ranking: follow the standings of the learners
    const lv = level || pick(LEVELS)
    const ok = countsFor(lv, n)
    e[i] = ok.length ? pick(ok) : nearest(lv, n)
  }
  const ability = abilities && abilities.length === n ? abilities : Array.from({ length: n }, () => 0.3 + rng() + rng()) // bell-shaped, so the scores spread like a real class
  const score = new Array(n).fill(0)
  for (let i = 1; i <= hp; i++) {
    if (!e[i]) continue
    const order = ability.map((w, j) => ({ j, k: Math.pow(Math.max(rng(), 1e-12), 1 / w) })).sort((a, b) => b.k - a.k) // weighted draw without replacement
    for (let t = 0; t < e[i]; t++) score[order[t].j]++
  }
  const freq = {}
  for (const s of score) freq[s] = (freq[s] || 0) + 1
  return { freq, correct: e, scores: score } // scores: the made score of learner 0..n-1 (only for the totals; the page does not keep it)
}

// builder S5: the Freq. are real (from the class record), so only the Correct numbers are made. Their total must equal the total of Score x Freq.,
// and they must be possible for those learners. Each row stays in its level when the real scores allow it.
// freq = { score: learners }. Returns { correct, missed: rows that could not keep the level that was set }, or null when there is nothing to fill.
export function fillCorrect({ hp, freq, marks = {}, rng = Math.random, plan = null }) {
  if (!plan) return fillCorrectOnce({ hp, freq, marks, rng })
  return retryRanked(() => fillCorrectOnce({ hp, freq, marks, rng, plan }), plan)
}
function fillCorrectOnce({ hp, freq, marks, rng, plan = null }) {
  const scores = []
  for (let s = 0; s <= hp; s++) for (let k = 0; k < (Number(freq?.[s]) || 0); k++) scores.push(s)
  const n = scores.length
  if (!n || !(hp > 0)) return null
  const total = scores.reduce((a, s) => a + s, 0)
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]
  const items = Array.from({ length: hp }, (_, i) => i + 1)
  const range = {}, e = {}
  const shift = plan ? total / hp / n - items.reduce((a, i) => a + (plan.targets[i] ?? plan.mps), 0) / hp : 0 // real average minus the average the ranking asks for
  for (const i of items) {
    const level = LEVELS.includes(marks[i]) ? marks[i] : null
    const ok = level ? countsFor(level, n) : []
    range[i] = !level ? [0, n] : ok.length ? [ok[0], ok.at(-1)] : [nearest(level, n), nearest(level, n)]
    // a row with no level starts near the average of the test, so the table looks like one class
    const avg = total / hp
    e[i] = level ? range[i][0] + Math.floor(rng() * (range[i][1] - range[i][0] + 1))
      : plan ? fromTarget(plan, i, n, rng, shift) // follow the competency ranking, moved so the average matches the real scores
        : Math.max(0, Math.min(n, Math.round(avg + (rng() - 0.5) * n * 0.5)))
  }
  let diff = total - items.reduce((a, i) => a + e[i], 0)
  // move one at a time: first rows with no level, then rows inside their level, and only then outside it
  while (diff !== 0) {
    const step = Math.sign(diff)
    const inside = (i) => e[i] + step >= range[i][0] && e[i] + step <= range[i][1]
    let can = items.filter((i) => !LEVELS.includes(marks[i]) && inside(i))
    if (!can.length) can = items.filter(inside)
    if (!can.length) can = items.filter((i) => e[i] + step >= 0 && e[i] + step <= n)
    if (!can.length) break
    e[pick(can)] += step
    diff -= step
  }
  // possible for these learners: the k most answered items cannot hold more than the learners can give to k items
  for (let guard = hp * n; guard > 0; guard--) {
    const order = [...items].sort((a, b) => e[b] - e[a])
    let sum = 0
    const bad = order.some((i, k) => { sum += e[i]; return sum > scores.reduce((a, s) => a + Math.min(s, k + 1), 0) })
    if (!bad) break
    e[order[0]]--; e[order.at(-1)]++
  }
  const missed = items.filter((i) => LEVELS.includes(marks[i]) && interpretation(r2((e[i] / n) * 100)) !== marks[i]).length
  return { correct: e, missed }
}

// ---- builder S7: a competency ranking (hardest to easiest) shapes the rows that have no level ----
export const HARD_N = 3 // the teacher marks up to 3 competencies as the hardest (and up to 3 as the easiest)
const TRIES = 40
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

// The competencies the ranking can use: the ones with at least one item inside 1..hp. [{ key, name, code, items }]
export const rankable = (hp, competencies) => mergedCompetencies(competencyTest(hp, competencies)).list.filter((c) => c.items.length)

// The picks of the quick mode as one order, hardest first: the hardest picks, then the others as they are listed, then the easiest picks (the first easiest pick is the last).
export function orderFromPicks(keys, hardest = [], easiest = []) {
  const h = hardest.filter((k) => keys.includes(k))
  const e = easiest.filter((k) => keys.includes(k) && !h.includes(k))
  return [...h, ...keys.filter((k) => !h.includes(k) && !e.includes(k)), ...[...e].reverse()]
}

// order = competency keys, hardest first. hard = the keys the teacher marked as the hardest (empty in the full ranking: then the first 3 of the order count).
// mps = the mean mastery (0..1) the class should land near. Returns { targets: { item: 0..1 }, order, hard, groups: [{ key, items }], mps }.
export function planFor({ hp, competencies, order = [], hard = [], mps, rng = Math.random }) {
  const groups = rankable(hp, competencies)
  const keys = groups.map((g) => g.key)
  const known = order.filter((k) => keys.includes(k))
  const fresh = keys.filter((k) => !known.includes(k)) // a competency added after the ranking goes to the middle
  const mid = Math.floor(known.length / 2)
  const ord = [...known.slice(0, mid), ...fresh, ...known.slice(mid)]
  const m = mps ?? 0.55 + rng() * 0.15
  const k = ord.length, spread = 0.5 // from the hardest to the easiest, about half the scale, centred on the mean
  const sum = {}, cnt = {}
  ord.forEach((key, idx) => {
    const p = clamp(m - spread / 2 + (k > 1 ? (spread * idx) / (k - 1) : spread / 2), 0.1, 0.97)
    for (const i of groups.find((g) => g.key === key).items) { sum[i] = (sum[i] || 0) + p; cnt[i] = (cnt[i] || 0) + 1 } // an item tagged twice takes the average
  })
  const targets = {}
  for (const i of Object.keys(sum)) targets[i] = sum[i] / cnt[i]
  const need = hardCountOf(k) || 1
  const picked = hard.filter((x) => keys.includes(x)).slice(0, need)
  return { targets, order: ord, hard: picked.length === need ? picked : ord.slice(0, need), groups: groups.map(({ key, items }) => ({ key, items })), mps: m }
}

// an item with no level and no typed Correct: the count that fits its target
// (each learner is a coin flip with the item's chance, so a group of 6 gets 3 to 6 out of 6 on an easy item, not 5 every time, and a group of 40 stays close to the target)
const binomial = (n, p, rng) => { let c = 0; for (let k = 0; k < n; k++) if (rng() < p) c++; return c }
const fromTarget = (plan, i, n, rng, shift = 0) => binomial(n, clamp((plan.targets[i] ?? plan.mps) + shift, 0.03, 0.97), rng)

// Do the hardest competencies really have the lowest mean mastery? (items with no Correct yet are left out)
export function rankHolds(correct, plan) {
  const means = plan.groups.map((g) => {
    const xs = g.items.map((i) => correct[i]).filter((v) => v !== undefined)
    return { key: g.key, m: xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null }
  }).filter((x) => x.m !== null)
  const hard = means.filter((x) => plan.hard.includes(x.key)), rest = means.filter((x) => !plan.hard.includes(x.key))
  if (!hard.length || !rest.length) return true
  return Math.max(...hard.map((x) => x.m)) < Math.min(...rest.map((x) => x.m))
}
// Draw again (a few dozen times at most) until the ranking holds. The last draw is kept when the levels the teacher set make it impossible.
function retryRanked(run, plan) {
  let first = null
  for (let t = 0; t < TRIES; t++) {
    const r = run()
    if (!r) return null
    if (rankHolds(r.correct, plan)) return { ...r, held: true }
    first = first || r
  }
  return { ...first, held: false }
}
