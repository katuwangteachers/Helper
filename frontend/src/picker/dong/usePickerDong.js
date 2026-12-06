import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDong } from '../../components/DongContext.jsx'
import { useT } from '../../components/LangContext.jsx'
import { minuteSeed } from '../../lib/calm.js'
import { baseEvent, sayLine } from './dongLines.js'

const SHOW_MS = 7000

// Dong on the stage. `stage` = { mode, total, on }. Returns { line: { text, mood } | null, muted, toggleMute, say(event, vars, phase) }.
// The volume is the app's own Dong setting (On / Only important / Off). The M key is in keys/keys.js (usePickerKeys calls toggleMute).
// `say` is for the next sessions (draw, groups): a comment that shows for a few seconds, then he goes back to the resting line.
export default function usePickerDong(stage) {
  const tr = useT()
  const { queue } = useDong()
  const volume = queue?.mode || 'on'
  const [muted, setMuted] = useState(false)
  const [extra, setExtra] = useState(null)
  const timer = useRef(0)
  const seed = minuteSeed(Date.now())

  const rest = useMemo(() => {
    const b = baseEvent(stage)
    return sayLine(b.event, { volume, muted }, { seed, vars: b.vars, tr })
  }, [stage.mode, stage.total, stage.on, volume, muted, seed, tr])

  const say = useCallback((event, vars = {}, phase = 'idle') => {
    const l = sayLine(event, { volume, muted, phase }, { seed: minuteSeed(Date.now()), vars, tr })
    clearTimeout(timer.current)
    setExtra(l)
    if (l) timer.current = setTimeout(() => setExtra(null), SHOW_MS)
  }, [volume, muted, tr])
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { if (muted) setExtra(null) }, [muted])

  return { line: extra || rest, muted, volume, toggleMute: () => setMuted((m) => !m), say }
}
