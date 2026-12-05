// avatar A5: when Dong speaks (plan.md section 5). Pure: no React, no timers, no storage. Tested in test/dongQueue.test.js.
import { dongLine } from './dongLines.js'

export const COOLDOWN_MS = 10 * 60 * 1000   // between two "notice" or "hello" popups
export const AUTO_HIDE_MS = 12000           // "success" and "hello" leave by themselves
export const MODES = ['on', 'important', 'off']
export const cleanMode = (v) => (MODES.includes(v) ? v : 'on')

const RANK = { warn: 3, notice: 2, success: 1, hello: 0 }
// 'error' ranks with the warnings. Progress and busy lines are not popups (A6): null.
export const typeOf = (kind) => {
  const head = String(kind).split('.')[0]
  if (head === 'error') return 'warn'
  return Object.hasOwn(RANK, head) ? head : null
}
const quiet = (kind) => ['notice', 'hello'].includes(typeOf(kind))
export const sticky = (kind) => ['notice', 'warn'].includes(typeOf(kind))
export const allowedInMode = (mode, kind) => mode !== 'off' && (mode !== 'important' || typeOf(kind) === 'warn' || kind === 'notice.sheets')
// "Later" hides a notice or warning for the rest of the day. An error is news every time, so it is never hidden.
const hidesForToday = (kind) => /^(notice|warn)\./.test(kind)

export const initQueue = ({ mode, hidden } = {}) => ({ mode: cleanMode(mode), hidden: { ...hidden }, current: null, waiting: [], quietAt: null, nextId: 1 })

export function reduceQueue(state, a) {
  if (a.type === 'say') {
    const { kind, vars = {}, key = kind, go = null, once = false, seed = 0 } = a.item
    if (!typeOf(kind) || !allowedInMode(state.mode, kind) || !dongLine(kind, vars) || state.hidden[key] === a.today) return state
    // the same subject again: keep its place, take the newer facts
    if (state.current?.key === key) return { ...state, current: { ...state.current, kind, vars, go } }
    const old = state.waiting.find((x) => x.key === key)
    const item = { id: old ? old.id : state.nextId, kind, vars, key, go, once, seed }
    const waiting = old ? state.waiting.map((x) => (x === old ? item : x)) : [...state.waiting, item]
    return { ...state, waiting, nextId: old ? state.nextId : state.nextId + 1 }
  }
  if (a.type === 'show') {
    if (state.current || a.blocked) return state
    const cool = state.quietAt === null || a.now - state.quietAt >= COOLDOWN_MS
    const ready = state.waiting.filter((x) => state.hidden[x.key] !== a.today && (cool || !quiet(x.kind)))
    if (!ready.length) return state
    const next = ready.reduce((best, x) => (RANK[typeOf(x.kind)] > RANK[typeOf(best.kind)] ? x : best))
    return {
      ...state, current: next, waiting: state.waiting.filter((x) => x !== next),
      quietAt: quiet(next.kind) ? a.now : state.quietAt,
      hidden: next.once ? { ...state.hidden, [next.key]: a.today } : state.hidden,
    }
  }
  if (a.type === 'close' || a.type === 'later') {
    const c = state.current
    if (!c || c.id !== a.id) return state
    const hidden = a.type === 'later' && hidesForToday(c.kind) ? { ...state.hidden, [c.key]: a.today } : state.hidden
    return { ...state, current: null, hidden }
  }
  if (a.type === 'mode') {
    const mode = cleanMode(a.mode)
    const keep = (x) => allowedInMode(mode, x.kind)
    return { ...state, mode, current: state.current && keep(state.current) ? state.current : null, waiting: state.waiting.filter(keep) }
  }
  return state
}

// Nothing on screen but something is held back by the cooldown: how long until it may show. null = no timer needed.
export const waitMs = (state, now) => {
  if (state.current || state.quietAt === null || !state.waiting.some((x) => quiet(x.kind))) return null
  return Math.max(0, state.quietAt + COOLDOWN_MS - now)
}

// How Dong stands for a line. "point" aims left, so only then does the bubble sit on his left.
export const lookFor = (kind, hasAction) => {
  const type = typeOf(kind)
  const mood = type === 'warn' ? 'worry' : type === 'success' || kind === 'notice.noneLeft' ? 'happy' : type === 'notice' && hasAction ? 'point' : 'hello'
  return { mood, tail: mood === 'point' ? 'right' : 'down' }
}
