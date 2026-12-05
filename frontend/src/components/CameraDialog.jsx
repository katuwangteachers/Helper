import { useEffect, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { useT } from './LangContext.jsx'
import { frameStatus } from '../lib/liveCheck.js'

const LOOK_SIDE = 800 // the long side of the small frame used for the live status
const EVERY_MS = 900

// s18: the phone's own camera in a pop-up. A yellow guide shows where the sheet goes, one status line says what to fix, one shutter button.
// Every picture is handed to onShot(file) (the Check queue reads it at once) and the camera stays open for the next paper.
export default function CameraDialog({ paper, onShot, onClose }) {
  const tr = useT()
  const video = useRef(null)
  const [state, setState] = useState({ level: 'none', text: 'Starting the camera…' })
  const [err, setErr] = useState('')
  const [taken, setTaken] = useState(0)
  const [flash, setFlash] = useState(false)
  const stream = useRef(null)
  const looking = useRef(false)
  const count = useRef(0) // a counter that is right even when two shutters are pressed close together

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
        if (!live) { s.getTracks().forEach((t) => t.stop()); return }
        stream.current = s
        const v = video.current
        v.srcObject = s
        await v.play().catch(() => {})
        setState({ level: 'none', text: 'Looking for the sheet. Fit the whole sheet in the frame, flat and well lit.' })
      } catch (e) {
        if (!live) return
        setErr(e && e.name === 'NotFoundError' ? 'No camera was found on this device.' : 'The camera is blocked. Allow the camera for this page in the browser, or add photos from the file box.')
      }
    })()
    return () => { live = false; stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null }
  }, [])

  // Every second or so: look at a small copy of the frame and say what is wrong.
  useEffect(() => {
    if (err) return undefined
    const cv = document.createElement('canvas')
    const id = setInterval(() => {
      const v = video.current
      if (looking.current || !v || !v.videoWidth) return
      looking.current = true
      try {
        const f = Math.min(1, LOOK_SIDE / Math.max(v.videoWidth, v.videoHeight))
        cv.width = Math.round(v.videoWidth * f); cv.height = Math.round(v.videoHeight * f)
        const ctx = cv.getContext('2d', { willReadFrequently: true })
        ctx.drawImage(v, 0, 0, cv.width, cv.height)
        setState(frameStatus(ctx.getImageData(0, 0, cv.width, cv.height), { paper, scale: 1 / f }))
      } catch { /* keep the last status */ }
      looking.current = false
    }, EVERY_MS)
    return () => clearInterval(id)
  }, [err, paper])

  const shoot = () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    const cv = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight })
    cv.getContext('2d').drawImage(v, 0, 0)
    cv.toBlob((b) => {
      if (!b) return
      const n = ++count.current
      setTaken(n); setFlash(true); setTimeout(() => setFlash(false), 250)
      onShot([new File([b], `camera-${Date.now().toString(36)}-${n}.jpg`, { type: 'image/jpeg' })])
    }, 'image/jpeg', 0.92)
  }

  return (
    <Modal title={tr('Phone camera')} onClose={onClose} wide>
      {err ? <p className="error" role="alert">{tr(err)}</p> : (
        <>
          <div className={`cam-box${flash ? ' flash' : ''}`}>
            <video ref={video} muted playsInline autoPlay />
            <div className="cam-guide" aria-hidden="true"><i /><i /><i /><i /></div>
            <div className={`cam-pill ${state.level}`} role="status" aria-live="polite">{tr(state.text)}</div>
          </div>
          <p className="muted">{tr('Put the whole answer sheet inside the yellow corners, flat and in good light. Take one picture for each sheet; the camera stays open.')}</p>
        </>
      )}
      <div className="modal-foot">
        {taken > 0 && <span className="chip">{taken === 1 ? tr('1 photo added') : tr('{n} photos added').replace('{n}', taken)}</span>}
        {!err && <button type="button" className="btn cam-shutter" onClick={shoot} aria-label={tr('Take the photo')}>{tr('Take the photo')}</button>}
        <button type="button" className={err ? 'btn' : 'btn secondary'} onClick={onClose}>{tr('Done')}</button>
      </div>
    </Modal>
  )
}
