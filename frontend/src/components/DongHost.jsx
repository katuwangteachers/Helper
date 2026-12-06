import { useEffect, useRef, useState } from 'react'
import Dong from './Dong.jsx'
import DongBubble from './DongBubble.jsx'
import DongProgress from './DongProgress.jsx'
import { useDong } from './DongContext.jsx'
import { useT } from './LangContext.jsx'
import { useTabHidden } from './useMotion.js'
import useEffects from './useEffects.js'
import useDongIdle from './useDongIdle.js'
import { idleMood, motionAllowed } from '../lib/dongLife.js'
import { NAME, dongLine, helloKind } from '../lib/dongLines.js'
import { AUTO_HIDE_MS, lookFor, sticky, waitMs } from '../lib/dongQueue.js'
import { dayKey } from '../lib/dongStore.js'
import './dongHost.css'

export const GREET_DELAY_MS = 1500
// While one of these is on screen Dong stays away: any pop-up (dialogs, print preview, camera), a batch of sheets being read, and the Random Picker stage (it has its own Dong).
export const BUSY_SCREEN = '[aria-modal="true"], .check-progress, .picker-stage'

// Watches the page only while Dong has something to say.
function useBlocked(watch) {
  const [blocked, setBlocked] = useState(true)
  useEffect(() => {
    if (!watch) { setBlocked(true); return undefined }
    const look = () => setBlocked(!!document.querySelector(BUSY_SCREEN))
    const seen = new MutationObserver(look)
    seen.observe(document.body, { childList: true, subtree: true })
    look()
    return () => seen.disconnect()
  }, [watch])
  return blocked
}

// The one place Dong appears: bottom right, one popup at a time. Never takes focus.
export default function DongHost({ onGo }) {
  const t = useT()
  const { say, queue, dispatch, job } = useDong()
  const hidden = useTabHidden()
  const { current, waiting } = queue || { current: null, waiting: [] }
  const screenBusy = useBlocked(!!current || waiting.length > 0)
  const blocked = screenBusy || (!!job && !job.hidden) // one Dong at a time: while a task is being told, the ordinary popups wait
  const [held, setHeld] = useState(false) // the pointer or the keyboard is on the bubble
  const box = useRef(null)

  // A greeting, once a day.
  useEffect(() => {
    const id = setTimeout(() => say(helloKind(new Date().getHours()), {}, { key: 'greeting', once: true }), GREET_DELAY_MS)
    return () => clearTimeout(id)
  }, [say])

  // Put the next one on screen, now or when the cooldown ends.
  useEffect(() => {
    if (current || hidden || blocked || !waiting.length) return undefined
    const show = () => dispatch({ type: 'show', now: Date.now(), today: dayKey(), blocked: false })
    show()
    const wait = waitMs(queue, Date.now())
    if (!wait) return undefined
    const id = setTimeout(show, wait)
    return () => clearTimeout(id)
  }, [queue, current, waiting, hidden, blocked, dispatch])

  const id = current?.id
  const kind = current?.kind
  useEffect(() => { setHeld(false) }, [id])
  // "success" and "hello" leave by themselves, but not while being read with the pointer or keyboard, or while out of sight.
  useEffect(() => {
    if (!id || sticky(kind) || held || hidden || blocked) return undefined
    const timer = setTimeout(() => dispatch({ type: 'close', id }), AUTO_HIDE_MS)
    return () => clearTimeout(timer)
  }, [id, kind, held, hidden, blocked, dispatch])

  const shown = current && !blocked ? current : null
  const line = shown ? dongLine(shown.kind, shown.vars, { seed: shown.seed, t }) : null

  // If the keyboard was inside the bubble, hand it to the page instead of losing it.
  const leave = (type) => {
    if (box.current?.contains(document.activeElement)) document.getElementById('main')?.focus({ preventScroll: true })
    dispatch({ type, id: shown.id, today: dayKey() })
  }
  const act = () => {
    const { go } = shown
    leave('close')
    if (typeof go === 'function') go()
    else onGo?.(go)
  }
  const action = line?.button && shown.go ? { label: line.button, onClick: act } : undefined
  const look = line ? lookFor(shown.kind, !!action) : null
  // avatar A8: a bubble nobody answers for a while: he looks at his wrist, yawns, then dozes. Still under Calm, Effects Off and reduced motion.
  const { level } = useEffects()
  const idle = useDongIdle(!!shown && motionAllowed({ level, hidden }))

  return (
    <>
      {/* always on the page, so screen readers hear each new line */}
      <DongProgress onGo={onGo} />
      <p className="dong-said" role="status">{line ? line.text : ''}</p>
      {line && (
        <div ref={box} className={`dong-host tail-${look.tail}`}
             onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
             onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <DongBubble key={shown.id} live={false} title={NAME} lines={[line.text]} tone={line.tone} tail={look.tail} primary={action}
                      secondary={sticky(shown.kind) ? { label: t('Later'), onClick: () => leave('later') } : undefined}
                      onClose={() => leave('later')} />
          <Dong mood={idleMood(idle, look.mood)} fast={idle === 'wrist'} title={NAME} />
        </div>
      )}
    </>
  )
}
