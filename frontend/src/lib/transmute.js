import { ADJUSTED_ROWS, isZeroBased, termGrade } from './ecr.js'

// s28: grade transmutation. A percentage score (0-100) becomes a grade through a table of rows [from %, grade].
// A row applies from its "from %" up to the next row's "from %". Modes: 'off' (no grade shown), 'deped' (built-in table), 'custom' (teacher's rows).

// DepEd adjusted transmutation table (DepEd Order 15, s. 2026), for SY 2026-2027. One copy, shared with the Class record.
// From SY 2027-2028 there is no table: the grade is the percent rounded to a whole number, lowest 60.
export const DEPED_ROWS = ADJUSTED_ROWS

export const MODES = [
  { value: 'off', label: 'Off (percent only)' },
  { value: 'deped', label: 'DepEd table' },
  { value: 'custom', label: 'My own table' },
]

export const defaultGradeSettings = () => ({ mode: 'deped', rows: DEPED_ROWS.map((r) => [...r]) })

const num = (v) => {
  if (typeof v === 'number') return v
  const n = Number(String(v ?? '').trim().replace(',', '.'))
  return String(v ?? '').trim() === '' ? NaN : n
}

// Plain-word problems with a table, or [] when it is good. Rows are [from, grade] (numbers or text).
export function rowProblems(rows) {
  const out = []
  if (!Array.isArray(rows) || rows.length < 1) return ['Add at least one row.']
  const from = rows.map((r) => num(r[0]))
  const grade = rows.map((r) => num(r[1]))
  if (from.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) out.push('Every "From %" must be a number from 0 to 100.')
  if (grade.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) out.push('Every grade must be a number from 0 to 100.')
  if (out.length) return out
  if (!from.includes(0)) out.push('One row must start at 0%, so every score gets a grade.')
  if (new Set(from).size !== from.length) out.push('Two rows start at the same percent.')
  return out
}

// Rows sorted from the highest "From %" down, as numbers. Throws nothing; call rowProblems first.
export const sortRows = (rows) => rows.map((r) => [num(r[0]), num(r[1])]).filter((r) => Number.isFinite(r[0]) && Number.isFinite(r[1])).sort((a, b) => b[0] - a[0])

// Settings as saved (anything wrong falls back to the DepEd table).
export function cleanGradeSettings(s) {
  const mode = s && MODES.some((m) => m.value === s.mode) ? s.mode : 'deped'
  const rows = s && Array.isArray(s.rows) && !rowProblems(s.rows).length ? sortRows(s.rows) : DEPED_ROWS.map((r) => [...r])
  return { mode, rows }
}

// The grade for a percentage, or null when grades are off or there is no percentage.
export function transmute(pct, settings, schoolYear = '') {
  if (pct === null || pct === undefined || pct === '' || !Number.isFinite(Number(pct))) return null
  const s = cleanGradeSettings(settings)
  if (s.mode === 'off') return null
  if (s.mode === 'deped' && isZeroBased(schoolYear)) return termGrade(Number(pct), schoolYear)
  const rows = s.mode === 'deped' ? DEPED_ROWS : s.rows
  const p = Math.max(0, Math.min(100, Number(pct)))
  for (const [from, grade] of rows) if (p >= from) return grade
  return rows[rows.length - 1][1]
}

// A function that turns a percentage into a grade (or null) for the current settings; null when grades are off.
export const gradeFn = (settings, schoolYear = '') => {
  const s = cleanGradeSettings(settings)
  return s.mode === 'off' ? null : (pct) => transmute(pct, s, schoolYear)
}

// Text of the table for the settings box: "98.4 -> 99" lines (used by the CSV and tests).
export const rowsText = (rows) => sortRows(rows).map(([f, g]) => `${f} → ${g}`).join('\n')
