// picker S4: Make groups rules (pure).
import { seeded } from '../pick/draw.js'

export const MAX_GROUPS = 50

// by: 'size' (people per group) or 'count' (number of groups). Leftover items are spread,
// so group sizes never differ by more than one: 25 items, size 5 -> 5 groups of 5;
// 7 items, size 3 -> groups of 4 and 3.
export function planGroups(n, by, value) {
  const total = Math.max(0, Math.trunc(Number(n)) || 0)
  const v = Math.trunc(Number(value)) || 0
  if (!total) return { count: 0, sizes: [], error: 'Add some items first.' }
  if (v < 1) return { count: 0, sizes: [], error: by === 'size' ? 'Group size must be at least 1.' : 'Need at least 1 group.' }
  let count = by === 'size' ? Math.max(1, Math.floor(total / v)) : Math.min(v, total)
  count = Math.min(count, MAX_GROUPS, total)
  const base = Math.floor(total / count); const extra = total % count
  const sizes = Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
  return { count, sizes, error: '' }
}

export function shuffle(arr, rng = Math.random) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Deal shuffled items one by one round the groups (like cards).
// Returns groups (arrays of item ids), and `rounds` = how many deal rounds it takes.
export function dealGroups(items, by, value, rng = Math.random) {
  const ids = items.filter((it) => it.on).map((it) => it.id)
  const plan = planGroups(ids.length, by, value)
  if (plan.error) return { groups: [], rounds: 0, error: plan.error }
  const order = shuffle(ids, rng)
  const groups = plan.sizes.map(() => [])
  order.forEach((id, k) => groups[k % plan.count].push(id))
  return { groups, rounds: Math.max(...plan.sizes), error: '' }
}

// Swap two items of the board. a, b = { g, i } (group index, place in the group). Never mutates.
export function swapItems(groups, a, b) {
  const ok = (p) => groups[p?.g] && p.i >= 0 && p.i < groups[p.g].length
  if (!ok(a) || !ok(b) || (a.g === b.g && a.i === b.i)) return groups
  const out = groups.map((g) => [...g]);
  [out[a.g][a.i], out[b.g][b.i]] = [out[b.g][b.i], out[a.g][a.i]]
  return out
}

export const groupWord = (w) => (['Group', 'Team', 'Table'].includes(w) ? w : 'Group')
export const groupLabel = (word, i) => `${groupWord(word)} ${i + 1}`

// Same seed gives the same deal (for repeatable tests and a "deal again" that can be explained).
export const dealSeeded = (items, by, value, seed) => dealGroups(items, by, value, seeded(seed))
