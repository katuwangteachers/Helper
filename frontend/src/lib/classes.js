// Classes (sections) and learners: pure helpers. No storage here (see classStore.js).
// A class belongs to a school year. A learner belongs to a class.

export const GRADES = [
  { value: 'K', label: 'Kindergarten' },
  ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `Grade ${i + 1}` })),
]
const gradeIndex = (v) => GRADES.findIndex((g) => g.value === String(v))
export const gradeLabel = (v) => GRADES.find((g) => g.value === String(v))?.label || (v ? `Grade ${v}` : '')

export const SEXES = [{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }]

// Ethnicity is the learner's own ethnic group, written as it is (e.g. "Ata-Manobo"). '' = none.
// A learner counts as IP (Indigenous Peoples) when an ethnicity is filled in; empty means not IP.
// "IP" alone is kept for a learner known to be IP whose group was not written (older records).
export function normalizeEthnicity(v) {
  const raw = String(v ?? '').replace(/\s+/g, ' ').trim()
  if (!/\p{L}/u.test(raw)) return '' // empty, a dash, "??"
  const t = raw.toLowerCase().replace(/[^a-z]+/g, ' ').trim()
  if (['nip', 'non ip', 'non indigenous', 'not ip', 'no', 'n', 'none', 'n a', 'na', 'not applicable'].includes(t)) return ''
  if (['ip', 'yes', 'y', 'indigenous', 'indigenous people', 'indigenous peoples'].includes(t)) return 'IP'
  return raw.slice(0, 60)
}
export const isIp = (l) => !!normalizeEthnicity(l?.ethnicity)

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// ---- classes ----
export const emptyClass = (schoolYear) => ({ id: '', schoolYear, grade: '', section: '', adviser: '' })

export function cleanClass(c) {
  return { ...c, grade: String(c.grade || ''), section: squash(c.section), adviser: squash(c.adviser) }
}

export const classLabel = (c) => [gradeLabel(c.grade), squash(c.section)].filter(Boolean).join(' - ')

// `others` = the other classes of the same school year.
export function classError(c, others = []) {
  if (!c.grade) return 'Choose a grade level.'
  if (!squash(c.section)) return 'Type the section name.'
  const key = squash(c.section).toLowerCase()
  if (others.some((o) => o.id !== c.id && String(o.grade) === String(c.grade) && squash(o.section).toLowerCase() === key)) {
    return 'This class already exists.'
  }
  return ''
}

export const sortClasses = (list) =>
  [...list].sort((a, b) => gradeIndex(a.grade) - gradeIndex(b.grade) || squash(a.section).localeCompare(squash(b.section), undefined, { sensitivity: 'base' }))

// ---- learners ----
export const cleanLrn = (v) => String(v ?? '').replace(/\D/g, '')

export function normalizeSex(v) {
  const t = String(v ?? '').trim().toLowerCase()
  if (['m', 'male', 'boy', 'lalaki'].includes(t)) return 'M'
  if (['f', 'female', 'girl', 'babae'].includes(t)) return 'F'
  return ''
}

export const emptyLearner = (classId) => ({ id: '', classId, lastName: '', firstName: '', middleName: '', lrn: '', sex: '', ethnicity: '' })

export function cleanLearner(l) {
  return {
    ...l,
    lastName: squash(l.lastName),
    firstName: squash(l.firstName),
    middleName: squash(l.middleName),
    lrn: cleanLrn(l.lrn),
    sex: normalizeSex(l.sex),
    ethnicity: normalizeEthnicity(l.ethnicity),
  }
}

// Middle name as initials, one letter per word: "Prias" -> "P.", "Dela Rosa" -> "DR.", "Ma. Luz" -> "ML.",
// "Anne-Marie" -> "AM.". A word already written as initials ("D.R.") keeps all its letters -> "DR.".
// Display only, the stored middle name is unchanged.
export function middleInitials(middleName) {
  const words = squash(middleName).split(/[\s-]+/).filter(Boolean)
  const letters = words.map((w) => {
    if (/^(\p{L}\.)+$/u.test(w)) return w.replace(/\./g, '').toUpperCase()
    return (w.match(/\p{L}/u) || [''])[0].toUpperCase()
  }).join('')
  return letters ? `${letters}.` : ''
}

// "Dela Cruz, Juan A."
export function learnerName(l) {
  const ini = middleInitials(l.middleName)
  const first = squash(l.firstName)
  const last = squash(l.lastName)
  return [last, first].filter(Boolean).join(', ') + (ini ? ` ${ini}` : '')
}

// `others` = the other learners of the same class.
export function learnerError(l, others = []) {
  const c = cleanLearner(l)
  if (!c.lastName) return 'Type the last name.'
  if (!c.firstName) return 'Type the first name.'
  if (c.lrn && c.lrn.length !== 12) return 'An LRN has 12 digits. Leave it empty if you do not have it yet.'
  if (c.lrn && others.some((o) => o.id !== l.id && o.lrn === c.lrn)) return 'Another learner in this class has the same LRN.'
  return ''
}

const nameKey = (l) => `${squash(l.lastName)}|${squash(l.firstName)}|${squash(l.middleName)}`.toLowerCase()

export function sortLearners(list, boysFirst = false) {
  const rank = (l) => (!boysFirst ? 0 : l.sex === 'M' ? 0 : l.sex === 'F' ? 1 : 2)
  return [...list].sort((a, b) => rank(a) - rank(b) ||
    nameKey(a).localeCompare(nameKey(b), undefined, { sensitivity: 'base' }))
}

export function classStats(list) {
  return {
    total: list.length,
    boys: list.filter((l) => l.sex === 'M').length,
    girls: list.filter((l) => l.sex === 'F').length,
    noLrn: list.filter((l) => !l.lrn).length,
    ip: list.filter(isIp).length,
    nonIp: list.filter((l) => !isIp(l)).length,
  }
}

// ---- importing a roster (paste or CSV/TSV file) ----
const HEADERS = {
  last: ['last name', 'lastname', 'surname', 'family name', 'last'],
  first: ['first name', 'firstname', 'given name', 'first'],
  middle: ['middle name', 'middlename', 'middle', 'mi', 'middle initial'],
  lrn: ['lrn', 'learner reference number', 'learner reference no', 'lrn no'],
  sex: ['sex', 'gender'],
  ethnicity: ['ethnicity', 'ethnic group', 'ip', 'ip status', 'ip non ip', 'ip or non ip', 'indigenous', 'indigenous people', 'indigenous peoples', 'ip ethnic group'],
  name: ['name', 'full name', 'learner', 'learner name', 'student', 'student name'],
}
const headerKey = (cell) => {
  const t = String(cell).toLowerCase().replace(/[^a-z]+/g, ' ').trim()
  return Object.keys(HEADERS).find((k) => HEADERS[k].includes(t)) || null
}

export function splitLine(line, d) {
  if (!d) return [line.trim().replace(/^"(.*)"$/, '$1')]
  const out = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += ch
    } else if (ch === '"' && cur === '') q = true
    else if (ch === d) { out.push(cur); cur = '' }
    else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

const detectDelimiter = (line) => {
  if (line.includes('\t')) return '\t'
  const c = (line.match(/,/g) || []).length
  const s = (line.match(/;/g) || []).length
  if (!c && !s) return null
  return c >= s ? ',' : ';'
}

const isInitial = (w) => /^[A-Za-z]{1,2}\.?$/.test(w)

// "Cruz, Juan A." or "Juan A. Cruz" -> parts
export function splitFullName(v) {
  const s = squash(v)
  if (!s) return { lastName: '', firstName: '', middleName: '' }
  let last, rest
  if (s.includes(',')) {
    const i = s.indexOf(',')
    last = s.slice(0, i).trim()
    rest = s.slice(i + 1).trim().split(' ').filter(Boolean)
  } else {
    const w = s.split(' ')
    last = w.pop()
    rest = w
  }
  let middle = ''
  if (rest.length > 1 && isInitial(rest[rest.length - 1])) middle = rest.pop()
  return { lastName: last, firstName: rest.join(' '), middleName: middle }
}

const isSexToken = (c) => /^(m|f|male|female|boy|girl)$/i.test(c.trim())
const isEthnicityToken = (c) => /^(ip|nip|non[\s-]?ip|not ip|indigenous)$/i.test(c.trim())

function rowFromCells(cells) {
  const c = cells.map((x) => x.trim())
  let lrn = '', sex = '', ethnicity = ''
  const lrnIdx = c.findIndex((x) => /^\d[\d\s-]{9,}$/.test(x))
  if (lrnIdx >= 0) { lrn = cleanLrn(c[lrnIdx]); c.splice(lrnIdx, 1) }
  for (let pass = 0; pass < 2; pass++) { // the last cells may be the sex and the IP / Non-IP, in either order
    const filled = c.filter(Boolean)
    const lastCell = filled[filled.length - 1]
    if (filled.length < 3 || !lastCell) break
    if (!sex && isSexToken(lastCell)) { sex = normalizeSex(lastCell); c.splice(c.lastIndexOf(lastCell), 1) }
    else if (!ethnicity && isEthnicityToken(lastCell)) { ethnicity = normalizeEthnicity(lastCell); c.splice(c.lastIndexOf(lastCell), 1) }
    else break
  }
  const text = c.filter(Boolean)
  if (text.length === 1) return { ...splitFullName(text[0]), lrn, sex, ethnicity }
  const [lastName = '', firstName = '', ...mid] = text
  return { lastName, firstName, middleName: mid.join(' '), lrn, sex, ethnicity }
}

// Returns { rows: [{lastName, firstName, middleName, lrn, sex, warning}], hadHeader }
export function parseRoster(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return { rows: [], hadHeader: false }
  const d = detectDelimiter(lines[0])
  const table = lines.map((l) => splitLine(l, d))
  const keys = table[0].map(headerKey)
  const known = keys.filter(Boolean).length
  const hasHeader = known >= 2 || (known === 1 && keys.includes('name') && table[0].length === 1)
  const body = hasHeader ? table.slice(1) : table
  const rows = []
  for (const cells of body) {
    let r
    if (hasHeader) {
      const get = (k) => { const i = keys.indexOf(k); return i >= 0 ? cells[i] || '' : '' }
      r = { lastName: get('last'), firstName: get('first'), middleName: get('middle'), lrn: cleanLrn(get('lrn')), sex: normalizeSex(get('sex')), ethnicity: normalizeEthnicity(get('ethnicity')) }
      if (!r.lastName && !r.firstName && keys.includes('name')) Object.assign(r, splitFullName(get('name')))
    } else r = rowFromCells(cells)
    r = { ...r, lastName: squash(r.lastName), firstName: squash(r.firstName), middleName: squash(r.middleName) }
    if (!r.lastName && !r.firstName) continue
    const warn = []
    if (!r.firstName) warn.push('No first name')
    if (r.lrn && r.lrn.length !== 12) warn.push('LRN is not 12 digits')
    rows.push({ ...r, warning: warn.join('. ') })
  }
  return { rows, hadHeader: hasHeader }
}

// Decide which rows to add. Skips a learner whose LRN (or, with no LRN, whose whole name) is already there.
export function planImport(rows, existing = []) {
  const lrns = new Set(existing.map((l) => l.lrn).filter(Boolean))
  const names = new Set(existing.map(nameKey))
  const add = [], skipped = []
  for (const r of rows) {
    if (r.lrn && lrns.has(r.lrn)) { skipped.push({ row: r, reason: 'Same LRN as another learner' }); continue }
    if (!r.lrn && names.has(nameKey(r))) { skipped.push({ row: r, reason: 'Already in the list' }); continue }
    if (r.lrn) lrns.add(r.lrn)
    names.add(nameKey(r))
    add.push(r)
  }
  return { add, skipped }
}

export const ROSTER_TEMPLATE = 'Last name,First name,Middle name,LRN,Sex,Ethnicity\nDela Cruz,Juan,Santos,123456789012,M,\nReyes,Maria,Lopez,123456789013,F,Ata-Manobo\n'

// " · Grade 8 - Molave" for a test's pick list, so two tests with the same name in different classes can be told apart.
export const classTag = (classes, t) => { const c = classes.find((x) => x.id === t.classId); return c ? ` · ${classLabel(c)}` : '' }
