import { useEffect, useRef } from 'react'
import { useDialogFocus } from './useDialogFocus.js'
import { Icon } from './Icons.jsx'
import { useT } from './LangContext.jsx'

const open = [] // pop-ups on screen, last = on top. Esc closes only the top one (a pop-up can open another).

// Simple pop-up. Esc or a click outside closes it.
export default function Modal({ title, onClose, wide, className = '', children }) {
  const t = useT()
  const me = useRef({})
  const close = useRef(onClose)
  const box = useRef(null)
  useDialogFocus(box) // comply C8: focus goes in, Tab stays inside, focus returns to the opener
  close.current = onClose
  useEffect(() => {
    const id = me.current
    open.push(id)
    const k = (e) => { if (e.key === 'Escape' && open[open.length - 1] === id) close.current() }
    window.addEventListener('keydown', k)
    return () => { window.removeEventListener('keydown', k); open.splice(open.indexOf(id), 1) }
  }, [])
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} tabIndex={-1} className={`modal ${wide ? 'wide' : ''} ${className}`.trim()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="close" /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
