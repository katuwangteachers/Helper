// builder S5: the Freq. of the Builder taken from one column of the class record (the saved scores, or the scores of the linked test). Pure (no React).
import { compsOf, entryOf, columnHps, EXAM_NAMES } from './ecr.js'
import { isIp } from './classes.js'
import { BUILD_MAX } from './trBuilder.js'

// The columns of a term that have a highest possible score: [{ id: 'ww0', comp, i, hps, label }]
export function recordColumns(rec, term, testsById) {
  const out = []
  for (const c of compsOf(rec)) {
    (rec.terms[term]?.cols[c.key] || []).forEach((col, i) => {
      const hps = columnHps(col, testsById)
      if (!(hps > 0)) return
      const name = c.key === 'ex' ? EXAM_NAMES[i] || `EX ${i + 1}` : `${c.short} ${i + 1}`
      out.push({ id: `${c.key}${i}`, comp: c.key, i, hps, label: `${name}${col.title ? `: ${col.title}` : ''} (/${hps})` })
    })
  }
  return out
}

// How many IP and Non-IP learners got each score in that column. Learners with no score, absent or excused are not counted.
export function recordFrequency({ rec, term, column, learners, testsById, scoreBy }) {
  const hp = Math.round(column.hps)
  const out = { hp, ip: {}, non: {}, counted: 0, left: 0, rounded: 0 }
  if (hp < 1 || hp > BUILD_MAX) return out
  for (const l of learners) {
    const e = entryOf(rec.terms[term], column.comp, column.i, l.id, testsById, scoreBy)
    if (e.value === null || e.value === undefined || e.mark) { out.left++; continue }
    const s = Math.min(hp, Math.max(0, Math.round(Number(e.value))))
    if (s !== Number(e.value)) out.rounded++
    const g = isIp(l) ? out.ip : out.non
    g[s] = (g[s] || 0) + 1
    out.counted++
  }
  return out
}
