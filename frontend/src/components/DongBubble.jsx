import { useEffect, useRef } from 'react'
import { useT } from './LangContext.jsx'
import { bubbleButtons, cleanLines, cleanTail, escCloses } from '../lib/dongBubble.js'
import './dongBubble.css'

// avatar A3: Dong's speech bubble. A card like the license notice: title, up to 2 lines, up to 2 buttons with words.
// title, lines and button labels arrive already translated and filled in (A4). Never takes focus; Esc calls onClose.
// live: false when the caller announces the text itself (DongHost).
// primary and secondary: { label, onClick }. tone "warn" uses the red edge. tail: "down" or "right", toward Dong.
export default function DongBubble({ title = 'Dong', lines, primary, secondary, onClose, tone, tail = 'down', live = true, className = '' }) {
  const t = useT()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const k = (e) => { if (escCloses(e, !!document.querySelector('[aria-modal="true"]'))) close.current?.() }
    window.addEventListener('keydown', k, true) // before a pop-up's own Esc, while the pop-up is still on screen
    return () => window.removeEventListener('keydown', k, true)
  }, [])
  const buttons = bubbleButtons(primary, secondary, onClose, t('Later'))
  return (
    <div className={`card dong-bubble tail-${cleanTail(tail)}${tone === 'warn' ? ' warn' : ''} ${className}`.trim()} role={live ? 'status' : undefined}>
      <div className="dong-bubble-text">
        <strong>{title}</strong>
        {cleanLines(lines).map((line, i) => <p key={i}>{line}</p>)}
      </div>
      {buttons.length > 0 && (
        <div className="dong-bubble-btns">
          {buttons.map((b) => <button key={b.kind} type="button" className={b.kind === 'primary' ? 'btn' : 'btn secondary'} onClick={b.onClick}>{b.label}</button>)}
        </div>
      )}
    </div>
  )
}
