import { useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import IconBtn from './IconBtn.jsx'
import { SET_LETTERS, MAX_SETS, setCountOf, setItemMap, keyForSet, newSetOrder } from '../lib/tests.js'

// Sets A to D (optional). Set A is the test as typed; the other sets shuffle the items inside each part.
export default function SetsCard({ test, onChange }) {
  const tr = useT()
  const L_ = (k, L) => tr(k).split('{L}').join(L)
  const [ask, setAsk] = useState('') // letter waiting for "Shuffle again" confirmation
  const count = setCountOf(test)
  const letters = SET_LETTERS.slice(1, count)

  // Choosing 3 sets shuffles B and C now; a set that already has a good shuffle keeps it.
  const choose = (n) => {
    const setOrders = {}
    for (const L of SET_LETTERS.slice(1, n)) {
      const have = (test.setOrders || {})[L] || {}
      const fresh = newSetOrder(test)
      setOrders[L] = Object.fromEntries(test.parts.map((p) => [p.id, have[p.id] && have[p.id].length === Number(p.count) ? have[p.id] : fresh[p.id]]))
    }
    onChange({ sets: n, setOrders })
  }
  const shuffle = (L) => {
    onChange({ setOrders: { ...(test.setOrders || {}), [L]: newSetOrder(test) } })
    setAsk('')
  }
  // Parts that lost their shuffle (items were added or removed) get a new one without touching the others.
  const fix = (L) => {
    const have = (test.setOrders || {})[L] || {}
    const fresh = newSetOrder(test)
    const o = Object.fromEntries(test.parts.map((p) => [p.id, have[p.id] && have[p.id].length === Number(p.count) ? have[p.id] : fresh[p.id]]))
    onChange({ setOrders: { ...(test.setOrders || {}), [L]: o } })
  }

  return (
    <div className="sets-box">
      <div className="key-head">
        <h3 className="parts-h">{tr('Sets')} <span className="muted">({tr('optional, A to D')})</span></h3>
        <div className="seg" role="group" aria-label={tr('Number of sets')}>
          {Array.from({ length: MAX_SETS }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={count === n ? 'on' : ''} onClick={() => choose(n)}>{n === 1 ? tr('1 set') : `${n} ${tr('sets')}`}</button>
          ))}
        </div>
      </div>
      {count === 1 ? (
        <p className="muted">{tr('One set. Choose 2 to 4 sets when neighbours should not have the same paper.')}</p>
      ) : (
        <>
          <p className="muted">{tr('Set A is the test above. In every other set the items inside each part are shuffled, so you rearrange the questions in Word to match. All sets use the same bubble sheet; only the answer key and the set letter change.')}</p>
          {letters.map((L) => {
            const { map, ready } = setItemMap(test, L)
            const k = keyForSet(test, L)
            const keyText = k.key.map((a, i) => (k.special[i + 1] ? (k.special[i + 1] === 'void' ? 'x' : '*') : a || '-')).join(k.key.some((a) => a.length > 1) ? ' ' : '')
            return (
              <div className="set-row" key={L}>
                <div className="set-row-head">
                  <strong>{tr('Set')} {L}</strong>
                  <span className={`chip ${ready ? '' : 'dim'}`}>{tr(ready ? 'Shuffled' : 'Needs a new shuffle')}</span>
                  <span className="part-tools">
                    {!ready && <button type="button" className="linklike" onClick={() => fix(L)}>{tr('Shuffle the missing parts')}</button>}
                    <IconBtn sm icon="shuffle" label={tr('Shuffle again')} onClick={() => (ready ? setAsk(L) : shuffle(L))} />
                  </span>
                </div>
                {ready && (
                  <details>
                    <summary>{L_('Item order and key of Set {L}', L)}</summary>
                    <p className="muted set-line"><b>{L_('Item in Set {L} → item in Set A:', L)}</b></p>
                    <p className="set-mono">{map.map((o, i) => `${i + 1}→${o}`).join('  ')}</p>
                    <p className="muted set-line"><b>{L_('Answer key of Set {L}:', L)}</b> {keyText.replace(/-/g, '').replace(/ /g, '') ? '' : tr('(no key yet in Set A)')}</p>
                    <p className="set-mono">{keyText}</p>
                    {Object.keys(k.special).length > 0 && <p className="muted">{tr('* bonus item, x void item.')}</p>}
                  </details>
                )}
              </div>
            )
          })}
        </>
      )}
      {ask && (
        <Modal title={L_('Shuffle Set {L} again?', ask)} onClose={() => setAsk('')}>
          <p>{L_('Set {L} gets a new item order and a new answer key. Sheets and papers already printed for Set {L} will no longer match it.', ask)}</p>
          <div className="modal-foot">
            <button type="button" className="btn secondary" onClick={() => setAsk('')}>{tr('Cancel')}</button>
            <button type="button" className="btn danger" onClick={() => shuffle(ask)}>{tr('Shuffle again')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
