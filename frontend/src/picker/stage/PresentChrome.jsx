import { useState } from 'react'
import { useT } from '../../components/LangContext.jsx'
import { barShown } from './present.js'
import { hintsFor } from '../keys/keys.js'

// What the stage shows for full screen. Not full: a small "Full screen" button in the corner.
// Full: a thin top bar (title, Exit pill) and a key strip, both fading when idle (`idle` comes from useIdleBar; `fades` false = always shown).
export default function PresentChrome({ full, mode = 'pick', title, idle, fades, onEnter, onExit }) {
  const tr = useT()
  const [inside, setInside] = useState(false)
  if (!full) {
    return <button type="button" className="btn secondary pk-fs-btn" onClick={onEnter} title={`${tr('Full screen')} (F)`}>{tr('Full screen')} <kbd>F</kbd></button>
  }
  const shown = barShown({ fades, idle, focusWithin: inside })
  const focus = { onFocus: () => setInside(true), onBlur: () => setInside(false) }
  return (
    <>
      <div className={`pk-bar pk-bar-top${shown ? '' : ' faded'}`} {...focus}>
        <span className="pk-bar-title">{title}</span>
        <button type="button" className="pk-exit" onClick={onExit}>{tr('Exit full screen')} <kbd>Esc</kbd></button>
      </div>
      <div className={`pk-bar pk-keys${shown ? '' : ' faded'}`} aria-hidden="true">
        {hintsFor(mode).map((k) => <span key={k.id}><kbd>{k.show}</kbd> {tr(k.text)}</span>)}
      </div>
    </>
  )
}
