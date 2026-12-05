// One naming format for tests, templates, pick lists and downloaded files:
//   Class Section Title Subject Term School Year   e.g. "Grade 8 Kamagong Term 2 Examination Mathematics 9 Term 2 2026-2027"
// A file adds what it is at the end, e.g. "... 2026-2027 - Answer sheets.pdf".
import { gradeLabel } from './classes.js'
import { testName } from './tests.js'

const clean = (s) => String(s ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
// A part that is already said earlier in the name is left out ("Term 2 Examination" already says Term 2).
export const nameOf = (...parts) => {
  let out = ''
  for (const p of parts.map(clean).filter(Boolean)) if (!out.toLowerCase().includes(p.toLowerCase())) out += `${out ? ' ' : ''}${p}`
  return out.slice(0, 150).trim()
}

export const testStem = (test, cls, year) => nameOf(cls && gradeLabel(cls.grade), cls?.section, testName(test), test.subject, test.term ? `Term ${test.term}` : '', year)
export const testLabel = (classes, test, year) => testStem(test, classes.find((c) => c.id === test.classId), year)
// A class record: title "Class record"; term = "Term 1", "Final grade", "All terms"...
export const recordStem = (cls, subject, term, year) => nameOf(cls && gradeLabel(cls.grade), cls?.section, 'Class record', subject, term, year)
export const classStem = (cls, what, year) => nameOf(cls && gradeLabel(cls.grade), cls?.section, what, year)
export const fileOf = (stem, kind, ext) => `${stem}${kind ? ` - ${clean(kind)}` : ''}.${ext}`
