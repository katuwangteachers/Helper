import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react'
import { initQueue, reduceQueue } from '../lib/dongQueue.js'
import { dayKey, readHidden, readMode, writeHidden, writeMode } from '../lib/dongStore.js'
import { reduceJob, startJob, throttleMs } from '../lib/dongProgress.js'
import { minuteSeed } from '../lib/calm.js'

// avatar A5: dong.say(kind, vars, { key, go, once }) from any screen. kind is a line from lib/dongLines.js;
// go is a page id or a function for the main button; once = never again today after it has shown.
// avatar A6: const job = dong.start('check', { total, go }); job.step({ done, flagged }); job.finish({ failed, go }) or job.fail({ go }).
// done and total are the task's own numbers. flagged = the number of a sheet that really needs the teacher. go = what the result button does.
// Off mode, an unknown kind or a total under 1 give a handle that does nothing, so a screen never has to ask first.
const nothing = () => {}
const INERT = { step: nothing, finish: nothing, fail: nothing }
const DongContext = createContext({ say: nothing, setMode: nothing, mode: 'off', queue: null, dispatch: nothing, start: () => INERT, job: null, hideJob: nothing, clearJob: nothing })
export const useDong = () => useContext(DongContext)

// The ticker changes at most 4 times a second. Between two changes the latest numbers wait in a ref and one timeout shows them.
// Nothing is scheduled while the window is hidden (the end of a job always shows the final state).
export function DongProvider({ children }) {
  const [queue, dispatch] = useReducer(reduceQueue, undefined, () => initQueue({ mode: readMode(), hidden: readHidden() }))
  const [job, dispatchJob] = useReducer((state, a) => (a.type === 'start' ? a.job : a.type === 'clear' ? null : reduceJob(state, a)), null)
  const say = useCallback((kind, vars, options = {}) => dispatch({ type: 'say', today: dayKey(), item: { ...options, kind, vars, seed: minuteSeed(Date.now()) } }), [])
  const setMode = useCallback((mode) => { writeMode(mode); dispatch({ type: 'mode', mode }) }, [])
  useEffect(() => { writeHidden(queue.hidden) }, [queue.hidden])

  const modeRef = useRef(queue.mode)
  modeRef.current = queue.mode
  const last = useRef({ id: 0, shownAt: null, pending: null, timer: 0 })
  const flush = useCallback(() => {
    const l = last.current
    clearTimeout(l.timer)
    l.timer = 0
    if (!l.pending) return
    const p = l.pending
    l.pending = null
    l.shownAt = p.now
    dispatchJob({ type: 'step', ...p })
  }, [])
  useEffect(() => () => clearTimeout(last.current.timer), [])
  // Off removes the progress teller too.
  useEffect(() => { if (queue.mode === 'off') { clearTimeout(last.current.timer); last.current.pending = null; dispatchJob({ type: 'clear' }) } }, [queue.mode])

  const start = useCallback((kind, { total, go } = {}) => {
    const l = last.current
    if (modeRef.current === 'off') return INERT
    const id = l.id + 1
    const made = startJob({ id, kind, total, now: Date.now(), go })
    if (!made) return INERT
    l.id = id
    clearTimeout(l.timer)
    l.timer = 0
    l.pending = null
    l.shownAt = Date.now()   // the "Let's go!" line also gets its quarter second before the first count replaces it
    dispatchJob({ type: 'start', job: made })
    const mine = () => last.current.id === id
    return {
      step: ({ done, flagged } = {}) => {
        if (!mine()) return
        const now = Date.now()
        l.pending = { id, done, flagged: flagged || (l.pending && l.pending.id === id ? l.pending.flagged : 0), now }
        const wait = throttleMs(l.shownAt, now)
        if (wait === 0) flush()
        else if (!l.timer && !document.hidden) l.timer = setTimeout(flush, wait)
      },
      finish: ({ failed, go } = {}) => {
        if (!mine()) return
        clearTimeout(l.timer); l.timer = 0; l.pending = null
        dispatchJob({ type: 'finish', id, failed, go, now: Date.now() })
      },
      fail: ({ go } = {}) => {
        if (!mine()) return
        clearTimeout(l.timer); l.timer = 0; l.pending = null
        dispatchJob({ type: 'fail', id, go, now: Date.now() })
      },
    }
  }, [flush])
  const hideJob = useCallback((id) => dispatchJob({ type: 'hide', id }), [])
  const clearJob = useCallback(() => dispatchJob({ type: 'clear' }), [])

  const value = useMemo(() => ({ say, setMode, mode: queue.mode, queue, dispatch, start, job, hideJob, clearJob }), [say, setMode, queue, start, job, hideJob, clearJob])
  return <DongContext.Provider value={value}>{children}</DongContext.Provider>
}
