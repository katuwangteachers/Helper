// picker S6: where the list comes from (pure). One list is chosen at a time: a class (read live), a saved list,
// the quick list (typed or pasted, kept only while the page is open) or numbers.
import { classLabel, sortLearners } from '../../lib/classes.js'
import { learnerTexts, makeItems, numberTexts, parseLines } from './items.js'

export const QUICK = 'quick'
export const NUMBERS = 'numbers'
export const classKey = (id) => `class:${id}`
export const savedKey = (id) => `saved:${id}`

export const emptyCtx = () => ({ classes: [], learners: [], saved: { lists: [] }, quick: { text: '', off: [] }, numbers: { a: 1, b: 30 }, classOff: {} })

// One chosen source as { key, kind, label, texts, off (positions), editable, error }.
export function resolveSource(key, ctx) {
  const c = { ...emptyCtx(), ...ctx }
  if (typeof key === 'string' && key.startsWith('class:')) {
    const cls = c.classes.find((x) => x.id === key.slice(6))
    if (cls) {
      const texts = learnerTexts(sortLearners(c.learners.filter((l) => l.classId === cls.id)))
      const off = (c.classOff[cls.id] || []).filter((i) => Number.isInteger(i) && i >= 0 && i < texts.length)
      return { key, kind: 'class', label: classLabel(cls), texts, off, editable: false, error: '' }
    }
  }
  if (typeof key === 'string' && key.startsWith('saved:')) {
    const l = c.saved.lists.find((x) => x.id === key.slice(6))
    if (l) return { key, kind: 'saved', label: l.name, texts: l.texts, off: l.off || [], editable: true, error: '' }
  }
  if (key === NUMBERS) {
    const r = numberTexts(c.numbers.a, c.numbers.b)
    return { key, kind: 'numbers', label: '', texts: r.texts, off: [], editable: true, error: r.error }
  }
  const texts = parseLines(c.quick.text)
  return { key: QUICK, kind: 'quick', label: '', texts, off: (c.quick.off || []).filter((i) => i >= 0 && i < texts.length), editable: true, error: '' }
}

// The options of the list chooser, in groups. `n` = items in each (switched-off ones included).
export function sourceOptions(ctx) {
  const c = { ...emptyCtx(), ...ctx }
  const groups = []
  const cls = c.classes.map((x) => ({ key: classKey(x.id), label: classLabel(x), n: c.learners.filter((l) => l.classId === x.id).length }))
  if (cls.length) groups.push({ group: 'Classes', options: cls })
  const sv = c.saved.lists.map((l) => ({ key: savedKey(l.id), label: l.name, n: l.texts.length }))
  if (sv.length) groups.push({ group: 'Saved lists', options: sv })
  groups.push({ group: 'Other', options: [
    { key: QUICK, label: 'Quick list', n: parseLines(c.quick.text).length },
    { key: NUMBERS, label: 'Numbers', n: resolveSource(NUMBERS, c).texts.length },
  ] })
  return groups
}

// The first source that makes sense when the page opens: the first class, else the first saved list, else the quick list.
export function defaultKey(ctx) {
  const c = { ...emptyCtx(), ...ctx }
  if (c.classes.length) return classKey(c.classes[0].id)
  if (c.saved.lists.length) return savedKey(c.saved.lists[0].id)
  return QUICK
}

// Is the remembered key still there (a class or list may have been removed)?
export const keyExists = (key, ctx) => {
  const c = { ...emptyCtx(), ...ctx }
  if (key === QUICK || key === NUMBERS) return true
  if (typeof key !== 'string') return false
  if (key.startsWith('class:')) return c.classes.some((x) => x.id === key.slice(6))
  if (key.startsWith('saved:')) return c.saved.lists.some((x) => x.id === key.slice(6))
  return false
}

export const sourceItems = (src) => makeItems(src.texts, src.off.map((i) => `i${i + 1}`))
export const counts = (items) => ({ total: items.length, on: items.filter((i) => i.on).length, off: items.filter((i) => !i.on).length })
