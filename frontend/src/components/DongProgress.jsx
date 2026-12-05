import { useEffect, useRef, useState } from 'react'
import Dong from './Dong.jsx'
import DongBubble from './DongBubble.jsx'
import { useDong } from './DongContext.jsx'
import { useT } from './LangContext.jsx'
import { useTabHidden } from './useMotion.js'
import { NAME, dongLine } from '../lib/dongLines.js'
import { AUTO_HIDE_MS } from '../lib/dongQueue.js'
import { announces, leavesByItself, lookForJob, tickerFor } from '../lib/dongProgress.js'
import './dongHost.css'

// avatar A6: Dong while a task works. The marker on his ring is the progress (top = 0, one lap = 100%); the bubble is the live count.
// It stands in the same corner as every other Dong bubble, and is allowed while a batch is being read (DongHost keeps its ordinary popups away).
// The line comes from the task's own numbers (lib/dongProgress.js). A screen reader hears the start, milestones and the end, not every count.
export default function DongProgress({ onGo }) {
  const t = useT()
  const { job, hideJob, clearJob } = useDong()
  const hidden = useTabHidden()
  const [held, setHeld] = useState(false) // the pointer or the keyboard is on the bubble
  const box = useRef(null)
  const said = useRef('')

  const ticker = job && !job.hidden ? tickerFor(job, Date.now()) : null
  const line = ticker ? dongLine(ticker.kind, ticker.vars, { t }) : null
  if (line && announces(ticker)) said.current = line.text
  if (!job) said.current = ''

  // A good ending leaves by itself, but not while it is being read, or while the window is out of sight.
  const id = job?.id
  const ends = !!job && !job.hidden && leavesByItself(job)
  useEffect(() => { setHeld(false) }, [id])
  useEffect(() => {
    if (!ends || held || hidden) return undefined
    const timer = setTimeout(() => clearJob(), AUTO_HIDE_MS)
    return () => clearTimeout(timer)
  }, [ends, held, hidden, clearJob])

  // If the keyboard was inside the bubble, hand it to the page instead of losing it.
  const leave = (then) => {
    if (box.current?.contains(document.activeElement)) document.getElementById('main')?.focus({ preventScroll: true })
    then()
  }
  const running = job?.status === 'running'
  const act = () => leave(() => { const { go } = job; clearJob(); if (typeof go === 'function') go(); else if (go) onGo?.(go) })
  const wants = ticker && ['progress.done', 'progress.failed', 'progress.flagged', 'error'].includes(ticker.kind) && job.go
  const primary = line?.button && wants ? { label: line.button, onClick: act } : undefined
  // A bubble always has a way out: "Hide" while it works, "Later" at the end.
  const secondary = line ? { label: running ? t('Hide') : t('Later'), onClick: () => leave(() => (running ? hideJob(job.id) : clearJob())) } : undefined
  const look = job && ticker ? lookForJob(job, ticker) : null

  return (
    <>
      <p className="dong-said" role="status">{said.current}</p>
      {line && (
        <div ref={box} className="dong-host tail-down dong-progress"
             onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
             onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <DongBubble live={false} title={NAME} lines={[line.text]} tone={line.tone} tail="down" primary={primary} secondary={secondary}
                      onClose={secondary.onClick} />
          <Dong mood={look.mood} title={NAME} markerDeg={look.deg} />
        </div>
      )}
    </>
  )
}
