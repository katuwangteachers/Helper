// picker S5: saved lists (meta key `pickerLists`, app.db setting: the same for every school year, carried by backups).
// Shape: { v: 1, lists: [{ id, name, texts: [string], off: [index], phone: boolean }] }
// `off` holds positions of switched-off items, so it survives items being re-read from the text.
import { getMeta, setMeta } from '../../db/db.js'
import { MAX_ITEMS, cleanText, makeItems } from './items.js'

export const LISTS_KEY = 'pickerLists'
export const MAX_LISTS = 30
export const MAX_NAME = 60
export const MAX_CHARS = 1_000_000   // the server's limit for this setting (appdata.py)

export const emptyLists = () => ({ v: 1, lists: [] })
const newListId = () => `l_${Math.random().toString(36).slice(2, 10)}`

const cleanName = (s) => cleanText(s).slice(0, MAX_NAME).trim()

function cleanOff(off, n) {
  if (!Array.isArray(off)) return []
  return [...new Set(off.filter((i) => Number.isInteger(i) && i >= 0 && i < n))].sort((a, b) => a - b)
}

// One list from anything: bad parts are dropped, never thrown on.
export function cleanList(raw, makeId = newListId) {
  if (!raw || typeof raw !== 'object') return null
  const name = cleanName(raw.name)
  if (!name) return null
  const texts = (Array.isArray(raw.texts) ? raw.texts : []).map(cleanText).filter(Boolean).slice(0, MAX_ITEMS)
  const id = typeof raw.id === 'string' && /^l_[a-z0-9]{1,16}$/.test(raw.id) ? raw.id : makeId()
  return { id, name, texts, off: cleanOff(raw.off, texts.length), phone: raw.phone === true }
}

// Everything saved, from anything. At most MAX_LISTS; ids unique; names kept as they are (two lists may share a name).
export function cleanLists(raw) {
  const out = emptyLists()
  const seen = new Set()
  for (const r of Array.isArray(raw?.lists) ? raw.lists : []) {
    if (out.lists.length >= MAX_LISTS) break
    const l = cleanList(r)
    if (!l) continue
    while (seen.has(l.id)) l.id = newListId()
    seen.add(l.id); out.lists.push(l)
  }
  return out
}

export const sizeOf = (data) => JSON.stringify(data).length
export const fits = (data) => sizeOf(data) <= MAX_CHARS

// Each change returns { data } or { error } (plain words). Nothing is mutated.
const fail = (error) => ({ error })
const done = (data) => (fits(data) ? { data } : fail('The saved lists are full. Delete a list or make one shorter.'))

export function addList(data, { name, texts, off = [], phone = false }, makeId = newListId) {
  if (data.lists.length >= MAX_LISTS) return fail(`Up to ${MAX_LISTS} saved lists.`)
  const l = cleanList({ id: makeId(), name, texts, off, phone }, makeId)
  if (!l) return fail('Give the list a name.')
  if (!l.texts.length) return fail('Add some items first.')
  return done({ ...data, lists: [...data.lists, l] })
}

export function updateList(data, id, patch) {
  const cur = data.lists.find((l) => l.id === id)
  if (!cur) return fail('That list is not there any more.')
  const l = cleanList({ ...cur, ...patch, id })
  if (!l) return fail('Give the list a name.')
  if (!l.texts.length) return fail('A saved list needs at least one item.')
  return done({ ...data, lists: data.lists.map((x) => (x.id === id ? l : x)) })
}

export const removeList = (data, id) => ({ ...data, lists: data.lists.filter((l) => l.id !== id) })

// A saved list as picker items (ids i1..., switched-off ones honoured).
export const listItems = (l) => makeItems(l.texts, (l.off || []).map((i) => `i${i + 1}`)).items

// The other direction: items back into what is saved.
export const itemsToSaved = (items) => ({ texts: items.map((it) => it.text), off: items.flatMap((it, i) => (it.on ? [] : [i])) })

export async function loadLists() {
  try { return cleanLists(await getMeta(LISTS_KEY, null)) } catch { return emptyLists() }
}
export const saveLists = (data) => {
  const clean = cleanLists(data)
  if (!fits(clean)) return Promise.reject(new Error('The saved lists are full.'))
  return setMeta(LISTS_KEY, clean)
}
