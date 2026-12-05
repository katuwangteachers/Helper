// Test templates: a test's shape (title, subject, parts, sets, TOS answer, competencies, optionally the answer key) saved once and reused.
// Kept in the app settings (key `testTemplates`), so they are the same in every school year and go into the backup.
import { cleanPart, cleanCompetencies, emptyTest, emptyCompetency, fitKey, newSetOrder, SET_LETTERS, setCountOf, totalItems, partRanges } from './tests.js'

export const MAX_TEMPLATES = 40
// An imported answer sheet (test.customSheet) travels with the template, so a new test from it prints and reads the same page.
const cleanSheet = (c) => (c && c.v === 1 && Array.isArray(c.bubbles) && c.bubbles.length && typeof c.image === 'string' && c.image ? c : null)
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
let seq = 0
const tplId = () => `tpl_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`

export function cleanTemplates(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const r of list) {
    const name = squash(r?.name)
    if (!name || !Array.isArray(r.parts) || !r.parts.length || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const parts = r.parts.map(cleanPart)
    const base = { parts }
    const row = {
      id: r.id || tplId(), name, saved: String(r.saved || ''),
      title: squash(r.title), subject: squash(r.subject), parts,
      sets: setCountOf(r), tos: r.tos === 'yes' || r.tos === 'no' ? r.tos : '',
      competencies: cleanCompetencies(r.competencies),
    }
    if (Array.isArray(r.key)) Object.assign(row, fitKey({ ...base, key: r.key, special: r.special }))
    const sheet = cleanSheet(r.customSheet)
    if (sheet) row.customSheet = sheet
    out.push(row)
    if (out.length >= MAX_TEMPLATES) break
  }
  return out
}

// A template from the test being edited. The class, term and school year stay out: they belong to the one test, not to the shape.
export function makeTemplate(test, name, { withKey = false } = {}) {
  const row = {
    name: squash(name), saved: new Date().toISOString(),
    title: test.title, subject: test.subject, parts: test.parts, sets: test.sets, tos: test.tos, competencies: test.competencies || [],
    customSheet: test.customSheet || null,
  }
  if (withKey) Object.assign(row, fitKey(test))
  return cleanTemplates([row])[0] || null
}

// Same name (any capitals) replaces the older template; a new name goes first. null when the list is full.
export function putTemplate(list, tpl) {
  const i = list.findIndex((x) => x.name.toLowerCase() === tpl.name.toLowerCase())
  if (i >= 0) return list.map((x, k) => (k === i ? { ...tpl, id: x.id } : x))
  if (list.length >= MAX_TEMPLATES) return null
  return [tpl, ...list]
}
export const hasTemplate = (list, name) => list.some((x) => x.name.toLowerCase() === squash(name).toLowerCase())

// A new test from a template: fresh part and competency ids (so nothing is shared with the template or another test).
export function testFromTemplate(tpl, classId = '', schoolYear = '', term = '1') {
  const parts = tpl.parts.map((p) => cleanPart({ ...p, id: '' })) // same order, so the key lines up item for item
  const base = {
    ...emptyTest(classId, schoolYear, term),
    title: tpl.title, subject: tpl.subject, parts, sets: tpl.sets, tos: tpl.tos,
    competencies: (tpl.competencies || []).map((c) => ({ ...c, id: emptyCompetency().id })),
  }
  const withKey = Array.isArray(tpl.key) ? { ...base, key: tpl.key, special: tpl.special || {} } : base
  const out = { ...withKey, ...fitKey(withKey) }
  if (tpl.customSheet) out.customSheet = { ...tpl.customSheet }
  out.setOrders = Object.fromEntries(SET_LETTERS.slice(1, out.sets).map((L) => [L, newSetOrder(out)])) // sets B to D get their own shuffle
  return out
}

// One line for the list: "3 parts · 40 items · 5 competencies".
export function templateStats(tpl) {
  return { parts: tpl.parts.length, items: totalItems(tpl), competencies: (tpl.competencies || []).filter((c) => c.name || c.code).length, hasKey: Array.isArray(tpl.key) && tpl.key.some(Boolean), hasSheet: !!tpl.customSheet, ranges: partRanges(tpl) }
}
