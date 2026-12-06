// picker S4: list items (pure, no React, no storage).
export const MAX_ITEM_LEN = 60
export const MAX_ITEMS = 500
export const MAX_NUMBERS = MAX_ITEMS

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// One item text: squashed, cut to MAX_ITEM_LEN.
export const cleanText = (s) => squash(s).slice(0, MAX_ITEM_LEN).trim()

// Typed or pasted text, one item per line. Empty lines are dropped.
export const parseLines = (text) => String(text ?? '').split(/\r?\n/).map(cleanText).filter(Boolean)

// texts -> items. `over` is true when the list was cut at MAX_ITEMS.
// Ids are positional (i1, i2...) so the same list gives the same ids.
export function makeItems(texts, off = []) {
  const clean = (texts || []).map(cleanText).filter(Boolean)
  const over = clean.length > MAX_ITEMS
  const offSet = new Set(off)
  const items = clean.slice(0, MAX_ITEMS).map((text, i) => ({ id: `i${i + 1}`, text, on: !offSet.has(`i${i + 1}`) }))
  return { items, over }
}

// "Remove duplicates": same text (ignoring case) keeps its first item.
export function removeDuplicates(items) {
  const seen = new Set()
  const out = []
  for (const it of items) {
    const k = it.text.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k); out.push(it)
  }
  return { items: out, removed: items.length - out.length }
}

export const duplicateCount = (items) => items.length - removeDuplicates(items).items.length

// Numbers list: from a to b (either order), whole numbers, at most MAX_NUMBERS.
export function numberTexts(a, b) {
  const x = Math.trunc(Number(a)); const y = Math.trunc(Number(b))
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { texts: [], error: 'Enter two whole numbers.' }
  const lo = Math.min(x, y); const hi = Math.max(x, y)
  if (hi - lo + 1 > MAX_NUMBERS) return { texts: [], error: `Up to ${MAX_NUMBERS} numbers.` }
  const texts = []
  for (let n = lo; n <= hi; n++) texts.push(String(n))
  return { texts, error: '' }
}

export const toggleItem = (items, id) => items.map((it) => (it.id === id ? { ...it, on: !it.on } : it))
export const activeItems = (items) => items.filter((it) => it.on)

// "First Middle-initial Last" display for a class learner (the app stores "Last, First M.").
const initial = (m) => { const s = squash(m); return s ? `${s[0].toUpperCase()}.` : '' }
export function displayName(l, { middle = false } = {}) {
  const first = squash(l?.firstName); const last = squash(l?.lastName)
  return [first, middle ? initial(l?.middleName) : '', last].filter(Boolean).join(' ')
}
export const learnerTexts = (learners, opts) => (learners || []).map((l) => displayName(l, opts)).filter(Boolean)
