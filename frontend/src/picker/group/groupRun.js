// picker S16: Make groups, the pure part (no React, no DOM): clean setup, the deal shown round by round, the summary, tap-to-swap.
import { MAX_GROUPS, swapItems } from './groupTools.js'

export const DEAL_MS = 450            // one deal round (Instant): a card to every group
export const MAX_SIZE = 500
export const DEFAULT_BY = 'size'
export const DEFAULT_VALUE = 4

export const cleanBy = (v) => (v === 'count' ? 'count' : 'size')
export function cleanValue(by, v) {
  const n = Math.trunc(Number(v)) || 1
  return Math.max(1, Math.min(cleanBy(by) === 'count' ? MAX_GROUPS : MAX_SIZE, n))
}

// The board while dealing: only the first `round` items of every group are shown.
export const dealtSoFar = (groups, round) => (groups || []).map((g) => g.slice(0, Math.max(0, round)))

// What the plan gives: number of groups, the biggest and the smallest size.
export function dealSummary(sizes) {
  const s = sizes || []
  if (!s.length) return { n: 0, size: 0, small: 0, even: true }
  const size = Math.max(...s); const small = Math.min(...s)
  return { n: s.length, size, small, even: size === small }
}

// Dong's clock marker shows how far the dealing is (degrees from the top).
export const markerForRound = (round, rounds) => (rounds > 0 ? Math.round((Math.min(round, rounds) / rounds) * 360) : 0)

// A tap on place `p` = { g, i }. First tap selects, a tap on the same place un-selects, a tap on another swaps the two.
export function tapItem(groups, sel, p) {
  if (!sel) return { groups, sel: p, swapped: false }
  if (sel.g === p.g && sel.i === p.i) return { groups, sel: null, swapped: false }
  const next = swapItems(groups, sel, p)
  return { groups: next, sel: null, swapped: next !== groups }
}
