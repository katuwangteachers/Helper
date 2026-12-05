import { useCallback, useEffect, useRef, useState } from 'react'
import { updateStatus, updateCheck, updateDownload, updateApply, updateRollback, updateSetAuto, updateLoad, phaseOf, needsRestart, waitForRestart, checkMessageKey, errorText, UpdateError } from '../lib/update.js'

// Online updates for the whole app (plan "update" S7). One instance lives in App: it reads the status, makes the quiet daily check once after
// the app opens, polls while a download runs, and runs the buttons. The server is the judge; this only shows and asks.
// A failed read keeps what was known and never blocks the app (an older server has no /api/update).
export default function useUpdate({ enabled = true, quietAfterMs = 4000 } = {}) {
  const [st, setSt] = useState(null)
  const [note, setNote] = useState('')        // words from the last button (Check now, an error)
  const [busy, setBusy] = useState('')        // '' | 'check' | 'apply' | 'restart'
  const timer = useRef(0)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const refresh = useCallback(() => updateStatus().then((s) => { if (alive.current) setSt(s); return s }).catch(() => null), [])

  useEffect(() => {
    if (!enabled) return undefined
    refresh()
    const quiet = setTimeout(() => { updateCheck(true).then((s) => { if (alive.current) setSt(s) }).catch(() => {}) }, quietAfterMs)
    return () => clearTimeout(quiet)
  }, [enabled, quietAfterMs, refresh])

  // While the server downloads, ask again every second.
  const phase = phaseOf(st)
  useEffect(() => {
    if (phase !== 'downloading') return undefined
    timer.current = setInterval(refresh, 1000)
    return () => clearInterval(timer.current)
  }, [phase, refresh])

  // missing_file names the file the server wants, so its own words are kept; every other known code has its own translated text.
  const fail = (e) => setNote(e instanceof UpdateError && e.code && e.code !== 'offline' && e.code !== 'missing_file' ? errorText(e.code) : e?.message || errorText(''))

  const checkNow = async () => {
    setBusy('check'); setNote('')
    try { const s = await updateCheck(false); setSt(s); setNote(checkMessageKey(s.result)) } catch (e) { fail(e) } finally { if (alive.current) setBusy('') }
  }
  const download = async () => { setNote(''); try { setSt(await updateDownload()) } catch (e) { fail(e) } }
  const load = async (files) => {
    setNote(''); setBusy('load')
    try { setSt(await updateLoad(files)); setNote('update.loaded') } catch (e) { fail(e) } finally { if (alive.current) setBusy('') }
  }
  const setAuto = async (on) => { try { setSt(await updateSetAuto(on)) } catch (e) { fail(e) } }
  const apply = async () => {
    setNote(''); const restart = needsRestart(st); setBusy(restart ? 'restart' : 'apply')
    try {
      const s = await updateApply()
      if (s.restart) { await waitForRestart(); window.location.reload(); return }
      if (s.reload) { window.location.reload(); return }
      setSt(s)
    } catch (e) { fail(e) }
    if (alive.current) setBusy('')
  }
  const rollback = async () => {
    setNote(''); setBusy('apply')
    try { const s = await updateRollback(); if (s.reload) { window.location.reload(); return }; setSt(s) } catch (e) { fail(e) }
    if (alive.current) setBusy('')
  }
  return { st, phase, note, busy, refresh, checkNow, download, apply, rollback, setAuto, load }
}
