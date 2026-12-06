// picker S4: Pick one rules (pure). The random source is passed in, so tests are repeatable.
export function seeded(seed) {           // mulberry32, returns () => [0,1)
  let a = (Number(seed) >>> 0) || 1
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const initDraw = (repeats = false) => ({ repeats: !!repeats, round: [], history: [] })

const onIds = (items) => items.filter((it) => it.on).map((it) => it.id)

// Items that can still be picked now.
export function eligible(items, st) {
  const on = onIds(items)
  if (st.repeats) return on
  const done = new Set(st.round)
  return on.filter((id) => !done.has(id))
}

// left in this round (repeats on: all active items, there is no round)
export const leftCount = (items, st) => eligible(items, st).length

// Pick one. Returns null when no item is switched on.
// fresh: the round was used up, so it started again before this pick.
// last:  this pick used up the round (never with repeats on).
export function pick(items, st, rng = Math.random) {
  const on = onIds(items)
  if (!on.length) return null
  let state = st
  let fresh = false
  let pool = eligible(items, state)
  if (!pool.length) { state = { ...state, round: [] }; pool = on; fresh = true }
  const id = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]
  const round = state.repeats ? state.round : [...state.round, id]
  const next = { ...state, round, history: [...state.history, id] }
  return { id, state: next, fresh, last: !state.repeats && eligible(items, next).length === 0 }
}

// Put the last pick back (it can be picked again in this round).
export function putBack(st) {
  if (!st.history.length) return st
  const id = st.history[st.history.length - 1]
  const history = st.history.slice(0, -1)
  const i = st.round.lastIndexOf(id)
  const round = i < 0 ? st.round : [...st.round.slice(0, i), ...st.round.slice(i + 1)]
  return { ...st, round, history }
}

// "Start over": the round is cleared, the history stays.
export const startOver = (st) => ({ ...st, round: [] })

// After items change: forget ids that no longer exist.
export function reconcile(items, st) {
  const ids = new Set(items.map((it) => it.id))
  return { ...st, round: st.round.filter((id) => ids.has(id)), history: st.history.filter((id) => ids.has(id)) }
}

// Instant shuffle: a run of ids ending on `finalId` for the quick "spin" of the Instant skin.
export function spinRun(items, finalId, steps = 12, rng = Math.random) {
  const ids = onIds(items)
  if (!ids.length) return []
  const run = []
  for (let i = 0; i < Math.max(0, steps - 1); i++) run.push(ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))])
  run.push(finalId)
  return run
}
