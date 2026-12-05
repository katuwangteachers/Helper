// Tests (quizzes) made of parts: pure helpers, no storage (see testStore.js).
// A test belongs to one class. A part has one type, an item count, and points per item.
// Types (plan.md, "Item types"): multiple choice A-B / A-C / A-D, true or false, word pool.

export const MAX_ITEMS = 100 // per test (decision 3 in plan.md is still open: is 100 enough?)
export const MAX_POOL = 10 // word pool tags, A-J or 1-10 (decision 3b)

// Words in the pool. With "use each word once" there is one word per item, so the pool is as big as the items.
export const poolSizeOf = (p) => (p.useOnce ? Math.max(2, Math.min(Number(p.count) || 1, MAX_POOL)) : Number(p.poolSize) || 5)

export const PART_TYPES = [
  { value: 'mc', label: 'Multiple choice' },
  { value: 'tf', label: 'True or False' },
  { value: 'pool', label: 'Word pool' },
]
export const MC_CHOICES = [
  { value: 2, label: 'A-B (2 choices)' },
  { value: 3, label: 'A-C (3 choices)' },
  { value: 4, label: 'A-D (4 choices)' },
]
export const TAG_STYLES = [
  { value: 'letters', label: 'Letters (A, B, C...)' },
  { value: 'numbers', label: 'Numbers (1, 2, 3...)' },
]

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']
export const romanOf = (i) => ROMAN[i] || String(i + 1)

let seq = 0
const partId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`

export function emptyPart(type = 'mc') {
  return { id: partId(), type, count: 10, points: 1, choices: 4, tagStyle: 'letters', poolSize: 5, useOnce: false }
}

export const emptyTest = (classId = '', schoolYear = '', term = '1') => ({
  id: '', classId, schoolYear, title: '', subject: '', term: String(term), parts: [emptyPart('mc')], tos: '', sets: 1, setOrders: {},
})

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const intIn = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback
}
const pointsOf = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.min(100, Math.round(n * 100) / 100) : 1
}

export function cleanPart(p) {
  const type = PART_TYPES.some((t) => t.value === p.type) ? p.type : 'mc'
  const out = {
    id: p.id || partId(), type,
    count: intIn(p.count, 1, MAX_ITEMS, 1),
    points: pointsOf(p.points),
    choices: intIn(p.choices, 2, 4, 4),
    tagStyle: p.tagStyle === 'numbers' ? 'numbers' : 'letters',
    poolSize: intIn(p.poolSize, 2, MAX_POOL, 5),
    useOnce: !!p.useOnce,
  }
  if (out.useOnce) out.poolSize = Math.max(2, Math.min(out.count, MAX_POOL))
  return out
}

export function cleanTest(t) {
  const out = { ...t, title: squash(t.title), subject: squash(t.subject), term: ['1', '2', '3'].includes(String(t.term)) ? String(t.term) : '1', parts: (t.parts || []).map(cleanPart), tos: t.tos === 'yes' || t.tos === 'no' ? t.tos : '' }
  return { ...out, ...fitKey(out), ...cleanSets(out), competencies: cleanCompetencies(t.competencies) }
}

// Make the test `target` items long by changing the last parts (each part keeps at least 1 item). null when it cannot be done.
export function resizeParts(parts, target) {
  const total = parts.reduce((n, p) => n + (Number(p.count) || 0), 0)
  if (target < parts.length || target > MAX_ITEMS) return null
  const out = parts.map((p) => ({ ...p }))
  let diff = target - total
  for (let i = out.length - 1; i >= 0 && diff !== 0; i--) {
    const cur = Number(out[i].count) || 0
    if (diff > 0) { out[i].count = cur + diff; diff = 0 } else { const take = Math.min(-diff, cur - 1); out[i].count = cur - take; diff += take }
  }
  return diff === 0 ? out : null
}

// ---- competencies (optional) ----
// `competencies`: [{ id, name, code, level, items }] where `items` is what the teacher typed, like "1-5, 8".
export const LEVELS = ['Remembering', 'Understanding', 'Applying', 'Analyzing', 'Evaluating', 'Creating']
let cseq = 0
export const emptyCompetency = () => ({ id: `c${Date.now().toString(36)}${(cseq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: '', code: '', level: '', items: '' })

// "Solves problems [M7NS-Ia-1]" -> name "Solves problems", code "M7NS-Ia-1" (the code only when the code box is empty).
export function splitCode(c) {
  const m = /^(.*?)\s*[\[(]\s*([A-Za-z0-9][A-Za-z0-9._\-/]*)\s*[\])]\s*$/.exec(String(c.name || ''))
  if (!m || !m[1].trim() || String(c.code || '').trim()) return c
  return { ...c, name: m[1].trim(), code: m[2].trim() }
}

export function cleanCompetencies(list) {
  return (Array.isArray(list) ? list : [])
    .map((c) => splitCode({ ...emptyCompetency(), ...c }))
    .map((c) => ({ ...c, id: c.id || emptyCompetency().id, name: squash(c.name), code: squash(c.code), level: LEVELS.includes(c.level) ? c.level : '', items: squash(c.items) }))
    .filter((c) => c.name || c.code || c.items)
}

// "1-5, 8" -> { items: [1,2,3,4,5,8], problems: [] }. Also reads "1 to 5", "1–5", "1;2".
export function parseItemRanges(text, total = MAX_ITEMS) {
  const items = new Set(), problems = []
  const parts = String(text ?? '').toLowerCase().replace(/\s+to\s+/g, '-').replace(/[–—]/g, '-').split(/[,;\s]+/).filter(Boolean)
  for (const tok of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(tok)
    if (!m) { problems.push(`"${tok}" is not an item number.`); continue }
    let a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2])
    if (a > b) [a, b] = [b, a]
    if (a < 1 || b > total) { problems.push(`${tok} is outside items 1-${total}.`); continue }
    for (let n = a; n <= b; n++) items.add(n)
  }
  return { items: [...items].sort((x, y) => x - y), problems }
}

export function itemsToText(items) {
  const xs = [...new Set(items)].sort((a, b) => a - b), out = []
  for (let i = 0; i < xs.length; ) {
    let j = i
    while (xs[j + 1] === xs[j] + 1) j++
    out.push(j - i >= 1 ? `${xs[i]}-${xs[j]}` : String(xs[i]))
    i = j + 1
  }
  return out.join(', ')
}

const ckey = (c) => (c.code ? `code:${c.code.toLowerCase()}` : `name:${c.name.toLowerCase()}`)

// Rows that name the same competency (same code, or no code and the same name) count as one.
// Returns [{ key, name, code, level, items: [n] }] and items tagged twice.
export function mergedCompetencies(t) {
  const total = totalItems(t)
  const map = new Map()
  for (const c of cleanCompetencies(t.competencies)) {
    if (!c.name && !c.code) continue
    const k = ckey({ ...c, name: c.name || c.code })
    const cur = map.get(k) || { key: k, name: c.name || c.code, code: c.code, level: c.level, items: [] }
    cur.items = [...new Set([...cur.items, ...parseItemRanges(c.items, total).items])].sort((a, b) => a - b)
    if (!cur.code && c.code) cur.code = c.code
    if (!cur.level && c.level) cur.level = c.level
    map.set(k, cur)
  }
  const list = [...map.values()]
  const seen = new Map(), twice = []
  for (const c of list) for (const n of c.items) {
    if (seen.has(n)) twice.push(n); else seen.set(n, c.key)
  }
  return { list, twice: [...new Set(twice)].sort((a, b) => a - b) }
}

// How many items have a competency. Untagged items show later as "(No competency)".
export function competencyCoverage(t) {
  const { list, twice } = mergedCompetencies(t)
  const tagged = new Set(list.flatMap((c) => c.items))
  const total = totalItems(t)
  return { competencies: list.length, tagged: tagged.size, untagged: total - tagged.size, twice }
}


// ---- sets A / B / C / D (optional, s11) ----
// Set A is the test as typed. Every other set shuffles the items INSIDE each part (parts keep their type, points and
// bubbles), so every set uses the same bubble sheet and only the key differs. `sets`: 1 to 4.
// `setOrders`: { B: { [part id]: [n numbers] } }. In Set B, item k of that part is item perm[k] of Set A (0-based, inside the part).
export const SET_LETTERS = ['A', 'B', 'C', 'D']
export const MAX_SETS = 4
export const setCountOf = (t) => intIn(t?.sets, 1, MAX_SETS, 1)
export const setLettersOf = (t) => SET_LETTERS.slice(0, setCountOf(t))

const validPerm = (perm, n) => Array.isArray(perm) && perm.length === n && new Set(perm).size === n && perm.every((v) => Number.isInteger(v) && v >= 0 && v < n)

// A random order of 0..n-1. Never the same as the original when n >= 2.
export function shufflePerm(n, rand = Math.random) {
  const id = Array.from({ length: n }, (_, i) => i)
  if (n < 2) return id
  for (let tries = 0; tries < 30; tries++) {
    const p = [...id]
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]] }
    if (p.some((v, i) => v !== i)) return p
  }
  return [...id.slice(1), id[0]]
}
export const newSetOrder = (t, rand = Math.random) => Object.fromEntries((t.parts || []).map((p) => [p.id, shufflePerm(Number(p.count) || 0, rand)]))

// Keep the number of sets in range and drop any part order that no longer fits (the part got more or fewer items).
export function cleanSets(t) {
  const sets = setCountOf(t), setOrders = {}
  for (const L of SET_LETTERS.slice(1, sets)) {
    const src = (t.setOrders || {})[L] || {}
    const o = {}
    for (const p of t.parts || []) if (validPerm(src[p.id], Number(p.count) || 0)) o[p.id] = src[p.id]
    setOrders[L] = o
  }
  return { sets, setOrders }
}

// For a set: map[n - 1] = the Set A item number that sits at item n of this set (null while a part has no valid shuffle).
export function setItemMap(t, L = 'A') {
  const map = []
  let at = 0, ready = true
  const ord = L === 'A' ? null : (t.setOrders || {})[L] || {}
  for (const p of t.parts || []) {
    const n = Number(p.count) || 0
    const perm = ord === null ? Array.from({ length: n }, (_, i) => i) : validPerm(ord[p.id], n) ? ord[p.id] : null
    if (!perm) ready = false
    for (let k = 0; k < n; k++) map.push(perm ? at + perm[k] + 1 : null)
    at += n
  }
  return { map, ready }
}

// The answer key (and bonus / void marks) as printed on the sheet of this set.
export function keyForSet(t, L = 'A') {
  const base = fitKey(t)
  if (L === 'A' || !SET_LETTERS.includes(L)) return { ...base, ready: true }
  const { map, ready } = setItemMap(t, L)
  const key = map.map((o) => (o ? base.key[o - 1] : ''))
  const special = {}
  map.forEach((o, i) => { if (o && base.special[o]) special[i + 1] = base.special[o] })
  return { key, special, ready }
}

// Letters of the sets that still need a shuffle, e.g. after items were added to a part.
export const setsNotReady = (t, letters = setLettersOf(t)) => letters.filter((L) => !setItemMap(t, L).ready)

// ---- answer key (optional) ----
// `key`: one entry per item ('' = not set, else one bubble such as 'B', 'T', '3').
// `special`: { [item number]: 'void' | 'bonus' }. Void = not counted. Bonus = everyone gets the points.
export function itemList(t) {
  const out = []
  ;(t.parts || []).forEach((part, partIndex) => {
    for (let k = 0; k < (Number(part.count) || 0); k++) out.push({ n: out.length + 1, part, partIndex })
  })
  return out
}

// When parts change (items added, a part moved or removed), keep each answer with its own part and item.
export function remapKey(oldT, newT) {
  const oldKey = fitKey(oldT).key
  const byPart = new Map() // part id -> { answers: [], special: [] } in item order within the part
  itemList(oldT).forEach((it) => {
    const e = byPart.get(it.part.id) || { answers: [], special: [] }
    e.answers.push(oldKey[it.n - 1]); e.special.push((oldT.special || {})[it.n] || '')
    byPart.set(it.part.id, e)
  })
  const seen = new Map()
  const key = [], special = {}
  itemList(newT).forEach((it) => {
    const k = seen.get(it.part.id) || 0; seen.set(it.part.id, k + 1)
    const e = byPart.get(it.part.id)
    key.push(e?.answers[k] || '')
    if (e?.special[k]) special[it.n] = e.special[k]
  })
  return { ...newT, key, special }
}

// Keep the key the same size as the test and drop answers that are no longer one of the bubbles.
export function fitKey(t) {
  const items = itemList(t)
  const old = Array.isArray(t.key) ? t.key : []
  const key = items.map((it, i) => (bubblesOf(it.part).includes(old[i]) ? old[i] : ''))
  const special = {}
  for (const [n, v] of Object.entries(t.special || {})) {
    if ((v === 'void' || v === 'bonus') && Number(n) >= 1 && Number(n) <= items.length) special[n] = v
  }
  return { key, special }
}

// { set, needed }: items that need an answer (not void, not bonus) and how many have one.
export function keyStatus(t) {
  const { key } = fitKey(t)
  const special = t.special || {}
  let set = 0, needed = 0
  key.forEach((a, i) => {
    if (special[i + 1]) return
    needed++
    if (a) set++
  })
  return { set, needed }
}

// Read a typed or pasted key such as "ABCDDCBA" or "A B C D" (plain answers only, no item numbers).
// "-", "?", "_" or "." leave an item empty. Returns { answers, problems }; good answers are kept even when others fail.
export function parseKeyString(t, text) {
  const items = itemList(t)
  const raw = String(text ?? '').trim().toUpperCase()
  const bigNumberPool = (t.parts || []).some((p) => p.type === 'pool' && p.tagStyle === 'numbers' && Number(p.poolSize) >= 10)
  const spaced = /[\s,;]/.test(raw) || bigNumberPool
  let tokens = raw ? (spaced ? raw.split(/[\s,;]+/) : [...raw]) : []
  tokens = tokens.map((x) => (x === 'TRUE' ? 'T' : x === 'FALSE' ? 'F' : x))
  const problems = []
  if (tokens.length > items.length) problems.push(`The key has ${tokens.length} answers but the test has ${items.length} items. The extra ones were left out.`)
  const answers = items.map(() => '')
  items.forEach((it, i) => {
    const a = tokens[i]
    if (a === undefined || /^[-?_.]$/.test(a)) return
    const b = bubblesOf(it.part)
    if (b.includes(a)) answers[i] = a
    else problems.push(`Item ${it.n}: "${a}" is not one of ${b[0]}-${b[b.length - 1]}.`)
  })
  if (tokens.length && tokens.length < items.length) problems.push(`Only ${tokens.length} of ${items.length} answers were given. The rest are empty.`)
  return { answers, problems }
}

// The key as one line, for the paste box.
export function keyToString(t) {
  const { key } = fitKey(t)
  const wide = key.some((a) => a.length > 1)
  return key.map((a) => a || '-').join(wide ? ' ' : '')
}


export const totalItems = (t) => (t.parts || []).reduce((n, p) => n + (Number(p.count) || 0), 0)
// Points a perfect paper can earn. A void item is not counted; a bonus item is (everyone gets it).
export function totalPoints(t) {
  const special = t.special || {}
  let sum = 0
  itemList(t).forEach((it) => { if (special[it.n] !== 'void') sum += Number(it.part.points) || 0 })
  return Math.round(sum * 100) / 100
}

// "1-10" or "11" for each part, in order.
export function partRanges(t) {
  let at = 1
  return (t.parts || []).map((p) => {
    const from = at, to = at + (Number(p.count) || 0) - 1
    at = to + 1
    return { from, to, text: from === to ? String(from) : `${from}-${to}` }
  })
}

// Bubbles shown per item: ["A","B","C","D"], ["T","F"], or the pool tags.
export function bubblesOf(p) {
  if (p.type === 'tf') return ['T', 'F']
  const n = p.type === 'mc' ? Number(p.choices) || 4 : poolSizeOf(p)
  if (p.type === 'pool' && p.tagStyle === 'numbers') return Array.from({ length: n }, (_, i) => String(i + 1))
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i))
}

export const partSummary = (p) => {
  const b = bubblesOf(p)
  if (p.type === 'tf') return 'True or False (T, F)'
  if (p.type === 'mc') return `Multiple choice (${b[0]}-${b[b.length - 1]})`
  return `Word pool (${b[0]}-${b[b.length - 1]}${p.useOnce ? ', each used once' : ''})`
}

// Plain words, or '' when the test is fine. A test with no title is allowed (Quick Test).
export function testError(t) {
  if (!t.classId) return 'Choose a class.'
  if (!t.parts?.length) return 'Add at least one part.'
  if (totalItems(t) > MAX_ITEMS) return `A test can have up to ${MAX_ITEMS} items.`
  const bad = t.parts.findIndex((p) => p.type === 'pool' && p.useOnce && Number(p.count) > MAX_POOL)
  if (bad >= 0) return `Part ${romanOf(bad)}: with "use each word once" a part can have up to ${MAX_POOL} items (the pool holds up to ${MAX_POOL} words).`
  return ''
}

export const testName = (t) => t.title || 'Untitled test'
export const sortTests = (list) => [...list].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))
