// Consolidator: the report settings behind the gear of the Consolidated report card.
//   order     the subjects in the order the teacher wants them (a subject not listed goes after, A-Z)
//   hidden    subjects left out of the all-subjects report
//   gradeMin / gradeMax   the lowest and highest grade level shown ('' = no limit)
//   groups    component subjects: [{ id, name, parts: [subject names], keep }]  e.g. MAPEH = Music and Arts + Physical Education and Health.
//             A group becomes one row; its MPS is the plain average of its parts' MPS (one vote per part). keep = also list the parts as rows.
// Stored as one setting of the current school year (lib/consolidateStore.js loadSettings / saveSettings). Pure functions only, so the report can use it anywhere.

// the key has the shape the database already accepts for the Consolidator (`consol_<letters and digits>_<number>`, db/db.js CONSOL_KEY). The first version used "consolSettings", which the database refuses as an unknown setting, so Save failed every time.
export const SETTINGS_KEY = 'consol_settings_1'
export const DEFAULTS = { order: [], hidden: [], gradeMin: '', gradeMax: '', groups: [] }

const str = (x, n) => String(x ?? '').trim().slice(0, n)
const grade = (x) => { const n = parseInt(x, 10); return Number.isFinite(n) && n >= 1 && n <= 12 ? String(n) : '' }
const uniq = (xs) => [...new Set(xs)]
export const keyOf = (s) => String(s ?? '').trim().toUpperCase()

export function cleanSettings(v) {
  const o = v && typeof v === 'object' ? v : {}
  // the caps keep the saved setting under the server's 10,000-character limit per setting (at most about 8,200 characters)
  const list = (xs, max = 40) => uniq((Array.isArray(xs) ? xs : []).map((x) => str(x, 50)).filter(Boolean)).slice(0, max)
  let gradeMin = grade(o.gradeMin), gradeMax = grade(o.gradeMax)
  if (gradeMin && gradeMax && Number(gradeMin) > Number(gradeMax)) [gradeMin, gradeMax] = [gradeMax, gradeMin]
  const groups = (Array.isArray(o.groups) ? o.groups : []).slice(0, 6).map((g, i) => ({
    id: str(g?.id, 20) || `g${i + 1}`, name: str(g?.name, 40), parts: list(g?.parts, 10), keep: !!g?.keep,
  })).filter((g) => g.name && g.parts.length)
  return { order: list(o.order), hidden: list(o.hidden), gradeMin, gradeMax, groups }
}

export const gradeIn = (g, s) => {
  const n = parseInt(g, 10)
  if (!Number.isFinite(n) || !s) return true
  return (!s.gradeMin || n >= Number(s.gradeMin)) && (!s.gradeMax || n <= Number(s.gradeMax))
}

// the names in the teacher's order: listed ones first (in that order), the rest A-Z
export function orderNames(names, order = []) {
  const at = new Map(order.map((n, i) => [keyOf(n), i]))
  return [...names].sort((a, b) => {
    const x = at.has(keyOf(a)) ? at.get(keyOf(a)) : Infinity, y = at.has(keyOf(b)) ? at.get(keyOf(b)) : Infinity
    return x === y ? String(a).localeCompare(String(b)) : x - y
  })
}

// ---- component subjects the school can add in one tap. Names found online (DepEd K to 12 and MATATAG curriculum guides):
// MAPEH = Music, Arts, Physical Education, Health. EPP (Grades 4-6) / TLE (Grades 7-10) = four components: ICT, Agri-Fishery Arts (AFA),
// Home Economics (called Family and Consumer Science, FCS, in MATATAG) and Industrial Arts (IA); EPP also names Entrepreneurship.
const TLE_PARTS = [/agri|fishery|\bafa\b/i, /industrial|\bia\b/i, /home econ|family and consumer|\bfcs\b|\bhe\b/i, /\bict\b|information.{0,12}comm/i]
export const PRESETS = [
  { id: 'mapeh', name: 'MAPEH', note: 'Music and Arts + Physical Education and Health', patterns: [/music/i, /^arts?$/i, /physical/i, /^health/i] },
  { id: 'tle', name: 'TLE', note: 'AFA + IA + Home Economics (FCS) + ICT', patterns: TLE_PARTS },
  { id: 'epp', name: 'EPP', note: 'AFA + IA + Home Economics (FCS) + ICT + Entrepreneurship', patterns: [...TLE_PARTS, /entrepreneur/i] },
]
// the subjects of the imported files that belong to a preset
export const presetParts = (preset, subjects) => subjects.filter((s) => preset.patterns.some((p) => p.test(String(s).trim())))
