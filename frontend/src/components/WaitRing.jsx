import { ringFraction } from '../lib/calm.js'

// lively L4: a small ring that empties while the "too many tries" wait runs out. Decoration: the note beside it already says the time.
const R = 14
const C = 2 * Math.PI * R
export default function WaitRing({ left, total }) {
  const f = ringFraction(left, total)
  return (
    <svg className="wait-ring" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" focusable="false">
      <circle className="wr-track" cx="18" cy="18" r={R} />
      <circle className="wr-run" cx="18" cy="18" r={R} strokeDasharray={C.toFixed(2)} strokeDashoffset={(C * (1 - f)).toFixed(2)} />
    </svg>
  )
}
