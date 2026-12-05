import { useEffect, useState } from 'react'
import { learnerName } from '../lib/classes.js'
import { useT } from './LangContext.jsx'
import { useLock } from './ReadOnly.jsx'
import { testName } from '../lib/tests.js'
import { EXAM_NAMES, columnHps, entryError, parseScore } from '../lib/ecr.js'
import { bandRows, compCols, shownComps, compsOfWeight } from '../lib/ecrSheet.js'

const show = (v) => (v === null || v === undefined ? '' : v)

// One typed score. Saves when you leave the box; Enter and the arrows move up and down; a copied Excel block fills down and right.
function ScoreBox({ value, hps, label, pos, onSave, onPasteBlock, onError }) {
  const tr = useT()
  const { on: ro, lock } = useLock()
  const [text, setText] = useState(String(show(value)))
  useEffect(() => { setText(String(show(value))) }, [value])
  const commit = () => {
    if (ro) return
    const m = entryError(text, hps)
    if (m) { onError(`${label}: ${tr(m)}`); setText(String(show(value))); return }
    if (parseScore(text) !== value && !(text.trim() === '' && value === null)) { onError(''); onSave(text) }
  }
  const move = (e, by) => {
    const next = e.target.closest('table').querySelector(`input[data-c="${pos.c}"][data-r="${pos.r + by}"]`)
    if (next) { e.preventDefault(); next.focus() }
  }
  return (
    <input className="ecr-in" inputMode="decimal" autoComplete="off" aria-label={label} data-r={pos.r} data-c={pos.c} value={text} readOnly={ro} title={lock().title}
      onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { commit(); move(e, e.shiftKey ? -1 : 1); e.preventDefault() }
        else if (e.key === 'ArrowDown') move(e, 1)
        else if (e.key === 'ArrowUp') move(e, -1)
        else if (e.key === 'Escape') setText(String(show(value)))
      }}
      onPaste={(e) => {
        const raw = e.clipboardData.getData('text').replace(/\r/g, '').replace(/\n$/, '')
        if (ro || !/[\n\t]/.test(raw)) return
        e.preventDefault()
        onPasteBlock(raw.split('\n').map((l) => l.split('\t')), pos)
      }} />
  )
}

// The editable sheet of one term.
export default function EcrSheet({ rec, term, table, testsById, onColumn, onScore, onPaste, onTestScore, onError }) {
  const tr = useT()
  const { lock } = useLock()
  const fmt = (k, o) => Object.entries(o).reduce((a, [x, v]) => a.split('{' + x + '}').join(String(v)), tr(k))
  const comps = shownComps(rec)
  const sheet = rec.terms[term]
  const typed = comps.flatMap((c) => compCols(rec, term, c.key).map((i) => ({ comp: c.key, i }))) // score columns, left to right
  const rows = new Map(table.rows.map((r) => [r.learner.id, r]))
  const ordered = bandRows(table.rows, (r) => [r.learner.id], 0)
  const span = 2 + comps.reduce((n, c) => n + compCols(rec, term, c.key).length + (c.key === 'ex' ? 2 : 3), 0) + 3
  const colLabel = (c, i) => (c.key === 'ex' ? EXAM_NAMES[i] : String(i + 1))

  // Paste a block: rows go down the learners, cells go right over the score columns.
  const pasteBlock = (block, pos) => {
    const ids = ordered.filter((r) => r.cells).map((r) => r.cells[0])
    const changes = []
    let skipped = 0
    block.forEach((line, y) => line.forEach((text, x) => {
      const id = ids[pos.r + y], at = typed[pos.c + x]
      if (!id || !at) { if (text.trim()) skipped++; return }
      const col = sheet.cols[at.comp][at.i]
      const hps = columnHps(col, testsById)
      if (col.testId || !hps || entryError(text, hps)) { if (text.trim()) skipped++; return }
      changes.push({ id, key: `${at.comp}${at.i}`, text })
    }))
    onPaste(changes, skipped)
  }

  let r = -1
  return (
    <div className="table-wrap ecr-wrap">
      <table className="table ecr-table">
        <thead>
          <tr>
            <th className="ecr-name" rowSpan={3}>{tr('Learner')}</th>
            {comps.map((c) => <th key={c.key} className="ecr-group" colSpan={compCols(rec, term, c.key).length + (c.key === 'ex' ? 2 : 3)}>{c.label} ({compsOfWeight(rec, c.key)}%)</th>)}
            <th className="ecr-half" rowSpan={3}>{tr('Initial grade')}</th><th className="ecr-half" rowSpan={3}>{tr('Term grade')}</th><th rowSpan={3}>{tr('Descriptor')}</th>
          </tr>
          <tr>
            {comps.map((c) => [
              ...compCols(rec, term, c.key).map((i) => <th key={`${c.key}${i}`} className="ecr-num">{colLabel(c, i)}</th>),
              ...(c.key === 'ex' ? ['PS', 'WS'] : ['Total', 'PS', 'WS']).map((x) => <th key={`${c.key}${x}`} className="ecr-calc">{x}</th>),
            ])}
          </tr>
          <tr className="ecr-hps">
            {comps.map((c) => {
              const cols = compCols(rec, term, c.key)
              const max = cols.reduce((n, i) => n + columnHps(sheet.cols[c.key][i], testsById), 0)
              return [
                ...cols.map((i) => {
                  const col = sheet.cols[c.key][i]
                  const hps = columnHps(col, testsById)
                  const test = col.testId ? testsById.get(col.testId) : null
                  const tip = test ? `${tr('From the test:')} ${testName(test)}` : col.testId ? tr('The test of this column was deleted') : col.title || tr('Set the highest possible score')
                  return (
                    <th key={`${c.key}${i}`}>
                      <button type="button" className={`ecr-max${test ? ' linked' : ''}${hps ? '' : ' empty'}`} title={tip} aria-label={fmt('{c} {i}, highest possible score {h}', { c: c.label, i: colLabel(c, i), h: hps || tr('not set') })} {...lock({ title: tip })} onClick={() => onColumn(c, i)}>{hps || '+'}</button>
                    </th>
                  )
                }),
                ...(c.key === 'ex' ? [] : [<th key={`${c.key}t`} className="ecr-calc">{max || ''}</th>]),
                <th key={`${c.key}p`} className="ecr-calc">100</th>,
                <th key={`${c.key}w`} className="ecr-calc">{compsOfWeight(rec, c.key)}%</th>,
              ]
            })}
          </tr>
        </thead>
        <tbody>
          {ordered.map((line) => {
            if (line.band) return <tr key={line.band} className="ecr-band"><td className="ecr-name">{line.band}</td><td colSpan={span - 1} /></tr>
            const row = rows.get(line.cells[0])
            r += 1
            const name = learnerName(row.learner)
            let c0 = -1
            return (
              <tr key={row.learner.id}>
                <td className="ecr-name">{name}</td>
                {comps.map((c) => {
                  const p = row.parts[c.key]
                  return [
                    ...compCols(rec, term, c.key).map((i) => {
                      c0 += 1
                      const e = p.entries[i]
                      const key = `${c.key}${i}`
                      const label = `${name}, ${c.short} ${colLabel(c, i)}`
                      return (
                        <td key={key} className="ecr-cell">
                          {e.linked ? (
                            testsById.has(sheet.cols[c.key][i].testId)
                              ? <button type="button" className={`ecr-linked ${e.mark ? 'mark' : ''}`} aria-label={label} {...lock()} onClick={() => onTestScore(row.learner, testsById.get(sheet.cols[c.key][i].testId))}>{e.mark || (e.value ?? '+')}</button>
                              : <span className="muted">?</span>
                          ) : e.hps ? (
                            <ScoreBox value={e.value} hps={e.hps} label={label} pos={{ r, c: c0 }} onSave={(text) => onScore(row.learner.id, key, text)} onPasteBlock={pasteBlock} onError={onError} />
                          ) : null}
                        </td>
                      )
                    }),
                    ...(c.key === 'ex' ? [] : [<td key={`${c.key}t`} className="ecr-calc">{show(p.total)}</td>]),
                    <td key={`${c.key}p`} className="ecr-calc">{show(p.ps)}</td>,
                    <td key={`${c.key}w`} className="ecr-calc">{show(p.ws)}</td>,
                  ]
                })}
                <td className="ecr-calc ecr-half">{show(row.initial)}</td>
                <td className={`ecr-grade ecr-half${row.grade !== null && row.grade < 75 ? ' low' : ''}`}>{show(row.grade)}</td>
                <td>{row.descriptor}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
