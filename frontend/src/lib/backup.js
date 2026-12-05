// Backup page helpers and sample data: pure, no storage or network here. The backup FILE itself is made and read by the server (lib/backupZip.js).
// Stores that hold the teacher's work. `meta` (theme, last page) is kept in the file but not counted.
export const COUNTED = [
  { store: 'classes', label: 'Classes' },
  { store: 'learners', label: 'Learners' },
  { store: 'tests', label: 'Tests' },
  { store: 'scans', label: 'Scans' },
  { store: 'scores', label: 'Scores' },
]

export function countRecords(data = {}) {
  const out = {}
  for (const { store } of COUNTED) out[store] = Array.isArray(data[store]) ? data[store].length : 0
  return out
}

export function formatWhen(iso) {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// "3 days ago" style note for the last backup.
export function agoText(iso, now = new Date()) {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return ''
  const days = Math.floor((now - d) / 86400000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

// ---- sample data (one class, flagged `sample: true` so it can be removed) ----
export const SAMPLE_CLASS_ID = 'sample_class'

const NAMES = [
  ['Santos', 'Maria', 'Reyes', 'F'], ['Dela Cruz', 'Juan', 'Bautista', 'M'], ['Garcia', 'Ana', 'Lopez', 'F'],
  ['Mendoza', 'Jose', 'Ramos', 'M'], ['Reyes', 'Angelica', 'Cruz', 'F'], ['Villanueva', 'Mark', 'Torres', 'M'],
  ['Aquino', 'Clarisse', 'Navarro', 'F'], ['Bautista', 'Paolo', 'Santos', 'M'], ['Castillo', 'Jasmine', 'Flores', 'F'],
  ['Domingo', 'Rafael', 'Aguilar', 'M'], ['Escobar', 'Katrina', 'Diaz', 'F'], ['Fernandez', 'Miguel', 'Soriano', 'M'],
]

export function buildSample(schoolYear) {
  const classRow = { id: SAMPLE_CLASS_ID, schoolYear, grade: '6', section: 'Sample', adviser: '', sample: true }
  const learners = NAMES.map(([lastName, firstName, middleName, sex], i) => ({
    id: `sample_learner_${i + 1}`,
    classId: SAMPLE_CLASS_ID,
    lastName, firstName, middleName, sex,
    lrn: String(900000000001 + i), // 12 digits, obviously fake
    sample: true,
  }))
  return { classes: [classRow], learners }
}

// Which records belong to the sample. Used to remove it again.
export function sampleIds(data) {
  const classIds = new Set((data.classes || []).filter((c) => c.sample).map((c) => c.id))
  const out = {}
  for (const store of Object.keys(data)) {
    out[store] = (data[store] || [])
      .filter((r) => r.sample === true || (store !== 'classes' && classIds.has(r.classId)))
      .map((r) => r.id)
  }
  return out
}
