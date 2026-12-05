import { useState } from 'react'
import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'
import { itemList, fitKey, bubblesOf, partRanges, partSummary, keyStatus, parseKeyString, keyToString, romanOf } from '../lib/tests.js'

const NEXT_MARK = { '': 'bonus', bonus: 'void', void: '' } // the Mark button goes round: none, bonus, void

// Answer key (shown in a pop-up on the Test page). One card per part, one compact cell per item: the number, a bubble for each
// choice with its letter inside, and a small Mark button. Click a bubble, or focus a cell and type the letter. Everything is optional.
export default function KeyEditor({ test, onChange }) {
  const tr = useT()
  const [text, setText] = useState('')
  const [problems, setProblems] = useState([])
  const [paste, setPaste] = useState(false)
  const [sure, setSure] = useState(false) // "Clear key" waits for a second click
  const items = itemList(test)
  const ranges = partRanges(test)
  const { key, special } = fitKey(test) // old tests (s7) have no key yet
  const st = keyStatus(test)
  const pct = st.needed ? Math.round((st.set / st.needed) * 100) : 100

  const setAns = (n, a) => onChange({ key: key.map((x, i) => (i === n - 1 ? a : x)) })
  const pick = (n, a) => setAns(n, key[n - 1] === a ? '' : a)
  const mark = (n) => {
    const next = { ...special }
    const v = NEXT_MARK[special[n] || '']
    if (v) next[n] = v; else delete next[n]
    onChange({ special: next })
  }
  // Typing a letter in a cell sets that answer and moves on to the next item; Backspace clears it.
  const onKey = (e, n, bubbles) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (special[n] || '')) return
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key
    if (bubbles.includes(k) && k.length === 1) { e.preventDefault(); setAns(n, k); e.currentTarget.nextElementSibling?.querySelector('button')?.focus() }
    else if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); setAns(n, '') }
  }
  const apply = () => {
    const r = parseKeyString(test, text)
    setProblems(r.problems)
    onChange({ key: r.answers })
    if (!r.problems.length) { setText(''); setPaste(false) }
  }
  const clear = () => { setProblems([]); setText(''); setSure(false); onChange({ key: items.map(() => ''), special: {} }) }
  const markText = { '': '-', bonus: tr('Bonus'), void: tr('Void') }

  return (
    <div className="ak">
      <div className="ak-bar">
        <div className="ak-prog">
          <span className="chip"><b>{st.set}</b> {tr('of')} {st.needed} {tr('set')}</span>
          <div className="ak-meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tr('Answer key')}><i style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="ak-tools">
          <button type="button" className={`btn secondary ${paste ? 'on' : ''}`} aria-expanded={paste} onClick={() => setPaste((v) => !v)}>{tr('Type or paste the whole key')}</button>
          {sure ? (
            <>
              <button type="button" className="btn danger" onClick={clear}>{tr('Yes, clear')}</button>
              <button type="button" className="btn secondary" onClick={() => setSure(false)}>{tr('Cancel')}</button>
            </>
          ) : <IconBtn icon="trash" variant="danger" label={tr('Clear key')} onClick={() => setSure(true)} disabled={!st.set && !Object.keys(special).length} />}
        </div>
      </div>

      {paste && (
        <div className="ak-paste">
          <textarea className="paste" rows={2} value={text} onChange={(e) => setText(e.target.value)} autoFocus
                    placeholder={keyToString(test).replace(/-/g, '') ? keyToString(test) : tr('Example: ABCDDCBA (or A B C D when a tag has two digits)')}
                    aria-label={tr('Answer key')} />
          <div className="actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn" onClick={apply} disabled={!text.trim()}>{tr('Use this key')}</button>
            <span className="muted">{tr('Use - for an item with no answer yet. Item order is part I first.')}</span>
          </div>
          {problems.length > 0 && <ul className="key-problems" role="alert">{problems.slice(0, 6).map((m, i) => <li key={i}>{tr(m)}</li>)}{problems.length > 6 && <li>{tr('...and {n} more.').replace('{n}', problems.length - 6)}</li>}</ul>}
        </div>
      )}

      <p className="muted ak-help">{tr('Click a bubble for each answer, or click an item and type its letter. Optional: you can add the key later.')}</p>

      {test.parts.map((part, pi) => {
        const mine = items.filter((it) => it.partIndex === pi)
        const bubbles = bubblesOf(part)
        const done = mine.filter((it) => key[it.n - 1] || special[it.n]).length
        const cellW = 44 + bubbles.length * 32 + 66 // number + bubbles + Mark button
        return (
          <section className="ak-part" key={part.id}>
            <div className="ak-part-head">
              <strong>{tr('Part')} {romanOf(pi)}</strong>
              <span className="muted">{tr('Items')} {ranges[pi]?.text} · {tr(partSummary(part))}</span>
              <span className="chip ak-part-chip"><b>{done}</b> {tr('of')} {mine.length}</span>
            </div>
            <div className="ak-grid" style={{ gridTemplateColumns: `repeat(auto-fill, ${cellW}px)` }}>
              {mine.map((it) => {
                const sp = special[it.n] || ''
                const have = key[it.n - 1]
                return (
                  <div key={it.n} className={`ak-q ${sp ? 'is-' + sp : ''} ${have ? 'has' : ''}`} onKeyDown={(e) => onKey(e, it.n, bubbles)}>
                    <span className="ak-n">{it.n}</span>
                    <span className="ak-bubs" role="group" aria-label={`${tr('Item')} ${it.n}`}>
                      {bubbles.map((b) => (
                        <button key={b} type="button" className={`ak-bub ${have === b && !sp ? 'on' : ''}`} disabled={!!sp}
                                aria-pressed={have === b && !sp} aria-label={`${tr('Item')} ${it.n}, ${b}`} onClick={() => pick(it.n, b)}>{b}</button>
                      ))}
                    </span>
                    <button type="button" className={`ak-mark ${sp ? 'on' : ''}`} onClick={() => mark(it.n)}
                            aria-label={`${tr('Item')} ${it.n} ${tr('Mark').toLowerCase()}: ${sp ? markText[sp] : tr('none')}`} title={tr('Mark')}>{markText[sp]}</button>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
      <p className="muted key-note">{tr('Mark: click it to go round: none, Bonus, Void. Bonus: everyone gets the points. Void: the item is not counted at all.')}</p>
    </div>
  )
}
