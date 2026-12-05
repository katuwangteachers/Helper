import { useEffect, useId, useRef, useState } from 'react'
import { ARMS, CHEEK, LETTERS, MOODS, MOUTHS, SLATE, TICKS, VIEW, cleanMood, heightPx, sizePx } from '../lib/dongMoods.js'
import { BLINK_MS, blinkDelayMs, eyeOffset, motionAllowed, motionFor, onceFor, seedFrom } from '../lib/dongLife.js'
import useEffects from './useEffects.js'
import { useTabHidden } from './useMotion.js'
import './dong.css'

// avatar A1: Dong, the Katuwang clock companion. The BrandLogo emblem (gold half, silver half, gold ring, 12 ticks, K2 as clock hands)
// with a face, white-gloved hands and two feet. Colours match BrandLogo and styles.css (gold, silver, slate).
// avatar A2: blink, wave, bob, eyes follow the pointer, marker steps once a second (busy: runs fast). Rules in lib/dongLife.js.
// Still under Calm, Effects Off, reduced motion, a hidden window and print.
// avatar A6: with markerDeg the dot sits on the ring at that angle (progress): it glides when motion is allowed and jumps when not.
// mood: hello, point, happy, busy, worry, sleepy (see lib/dongMoods.js). size: sm, md, lg or a width in px. markerDeg: where the dot on the ring sits (0 = top); give it to hold the dot there.
function usePrinting() {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const on = () => setPrinting(true)
    const off = () => setPrinting(false)
    window.addEventListener('beforeprint', on)
    window.addEventListener('afterprint', off)
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off) }
  }, [])
  return printing
}

// One timeout at a time, and none at all while Dong is still.
function useBlink(ref, on, seed) {
  useEffect(() => {
    const el = ref.current
    if (!on || !el) return undefined
    let timer = 0
    let n = 0
    const wait = () => {
      timer = setTimeout(() => {
        el.setAttribute('data-blink', '1')
        timer = setTimeout(() => { el.removeAttribute('data-blink'); n += 1; wait() }, BLINK_MS)
      }, blinkDelayMs(seed, n))
    }
    wait()
    return () => { clearTimeout(timer); el.removeAttribute('data-blink') }
  }, [ref, on, seed])
}

// The pupils face the pointer. At most one update per frame, written straight to the group (no React re-render).
function useEyesFollow(svgRef, eyesRef, on, lx, ly) {
  useEffect(() => {
    const svg = svgRef.current
    const eyes = eyesRef.current
    if (!on || !svg || !eyes) return undefined
    let frame = 0
    let px = 0
    let py = 0
    const look = () => {
      frame = 0
      const box = svg.getBoundingClientRect()
      const [x, y] = eyeOffset(px - box.left - ((60 - VIEW.x) / VIEW.w) * box.width, py - box.top - ((42 - VIEW.y) / VIEW.h) * box.height)
      eyes.style.transform = `translate(${x - lx}px, ${y - ly}px)`   // the group inside already sits at the mood's own look
    }
    const move = (e) => { px = e.clientX; py = e.clientY; if (!frame) frame = requestAnimationFrame(look) }
    window.addEventListener('pointermove', move, { passive: true })
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(frame); eyes.style.transform = '' }
  }, [svgRef, eyesRef, on, lx, ly])
}

// fast: the hands spin for a moment (the glance at his wrist, A8). Only when motion is allowed and the marker is not held.
export default function Dong({ mood = 'hello', size = 'md', title = 'Dong', markerDeg, className = '', fast = false }) {
  const id = useId().replace(/\W/g, '')
  const m = MOODS[cleanMood(mood)]
  const w = sizePx(size)
  const armL = ARMS.left[m.left]
  const armR = ARMS.right[m.right]
  const [lx, ly] = m.look
  const svgRef = useRef(null)
  const eyesRef = useRef(null)
  const { level } = useEffects()
  const hidden = useTabHidden()
  const printing = usePrinting()
  const held = typeof markerDeg === 'number'
  const allowed = motionAllowed({ level, hidden, printing })
  const move = motionFor(mood, { allowed, held, fast })
  const once = onceFor(mood, allowed)
  useBlink(svgRef, move.blink, seedFrom(id))
  useEyesFollow(svgRef, eyesRef, move.follow, lx, ly)
  return (
    <svg ref={svgRef} data-motion={allowed ? 'on' : 'off'} className={`dong ${className}`} width={w} height={heightPx(w)} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} role="img" aria-label={title}>
      <defs>
        <clipPath id={`${id}c`}><circle cx="60" cy="60" r="45" /></clipPath>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F1D77A" /><stop offset=".55" stopColor="#D4AF37" /><stop offset="1" stopColor="#B8932B" /></linearGradient>
        <linearGradient id={`${id}v`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#E2E8F0" /><stop offset="1" stopColor="#A8B2BD" /></linearGradient>
      </defs>
      <path className="dong-edge" d="M46 114V122M74 114V122" fill="none" stroke="#A8B2BD" strokeWidth="6.4" strokeLinecap="round" />
      <path d="M46 114V122M74 114V122" stroke={SLATE} strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse className="dong-foot" cx="44" cy="123" rx="10" ry="4.5" fill={SLATE} />
      <ellipse className="dong-foot" cx="76" cy="123" rx="10" ry="4.5" fill={SLATE} />
      <g className={move.bob ? 'dong-bob' : undefined}>
        <path className="dong-edge" d={armL.d} fill="none" stroke="#A8B2BD" strokeWidth="7.4" strokeLinecap="round" />
        <path d={armL.d} fill="none" stroke={SLATE} strokeWidth="5" strokeLinecap="round" />
        <circle cx={armL.x} cy={armL.y} r="5.5" fill="#FFFFFF" stroke={SLATE} strokeWidth="1" />
        <g className={move.wave ? 'dong-wave' : undefined}>
          <path className="dong-edge" d={armR.d} fill="none" stroke="#A8B2BD" strokeWidth="7.4" strokeLinecap="round" />
          <path d={armR.d} fill="none" stroke={SLATE} strokeWidth="5" strokeLinecap="round" />
          <circle cx={armR.x} cy={armR.y} r="5.5" fill="#FFFFFF" stroke={SLATE} strokeWidth="1" />
        </g>
        {m.sheet && (
          <g>
            <rect x={armR.x - 6} y={armR.y - 28} width="17" height="22" rx="1.5" fill="#FFFFFF" stroke={SLATE} strokeWidth="1" />
            <path d={`M${armR.x - 3} ${armR.y - 23}H${armR.x + 8}M${armR.x - 3} ${armR.y - 19}H${armR.x + 8}M${armR.x - 3} ${armR.y - 15}H${armR.x + 5}`} stroke="#A8B2BD" strokeWidth="1" strokeLinecap="round" fill="none" />
          </g>
        )}
        <circle cx="60" cy="60" r="55" fill="none" stroke={`url(#${id}g)`} strokeWidth="6" />
        <circle cx="60" cy="60" r="50.5" fill="none" stroke="#5E4A10" strokeWidth="3.4" />
        <path d={TICKS} stroke="#F1D77A" strokeWidth="1.3" strokeLinecap="round" fill="none" />
        <circle cx="60" cy="60" r="47.5" fill="none" stroke={`url(#${id}v)`} strokeWidth="2.5" />
        <g clipPath={`url(#${id}c)`}>
          <rect x="15" y="15" width="90" height="90" fill={`url(#${id}v)`} />
          <path d="M60 15a45 45 0 0 0 0 90z" fill={`url(#${id}g)`} />
          {once.shine && <g className="dong-shine"><rect x="0" y="10" width="12" height="100" fill="#FFFFFF" opacity=".5" transform="skewX(-20)" /></g>}
        </g>
        <line x1="60" y1="15" x2="60" y2="105" stroke={SLATE} strokeOpacity=".35" strokeWidth="1.6" />
        <path d="M20 40Q27 24 44 17" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity=".45" />
        <g className="dong-ride" style={{ transform: `rotate(${held ? markerDeg : 0}deg)` }}>
          <g className={move.marker === 'still' ? 'dong-marker' : `dong-marker dong-${move.marker}`}>
            <circle className={once.pulse ? 'dong-pulse' : undefined} cx="60" cy="5" r="4.6" fill="#D4AF37" opacity=".5" />
            <circle cx="60" cy="5" r="2.8" fill="#FFF3C9" />
          </g>
        </g>
        {m.eyes === 'open' && (
          <g className="dong-lids">
            <g ref={eyesRef} className="dong-follow">
              <g transform={`translate(${lx} ${ly})`}>
                <circle cx="46" cy="42" r="7" fill={SLATE} /><circle cx="74" cy="42" r="7" fill={SLATE} />
                <circle cx="43.5" cy="39.5" r="2.4" fill="#FFFFFF" /><circle cx="71.5" cy="39.5" r="2.4" fill="#FFFFFF" />
              </g>
            </g>
          </g>
        )}
        {m.eyes === 'happy' && <path d="M39 44Q46 36 53 44M67 44Q74 36 81 44" fill="none" stroke={SLATE} strokeWidth="2.8" strokeLinecap="round" />}
        {m.eyes === 'closed' && <path d="M39 42Q46 47 53 42M67 42Q74 47 81 42" fill="none" stroke={SLATE} strokeWidth="2.6" strokeLinecap="round" />}
        {m.brows && <path d="M39 35L53 31M81 35L67 31" fill="none" stroke={SLATE} strokeWidth="2.2" strokeLinecap="round" />}
        <circle cx="36" cy="54" r="4.5" fill={CHEEK} opacity=".45" />
        <circle cx="84" cy="54" r="4.5" fill={CHEEK} opacity=".45" />
        <path d={MOUTHS[m.mouth]} fill="none" stroke={SLATE} strokeWidth="2.2" strokeLinecap="round" />
        <g transform="translate(60 83) scale(.42) translate(-60 -60)" fill="none" stroke={SLATE} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
          {LETTERS.map((d) => <path key={d} d={d} />)}
          <circle cx="30" cy="60" r="5" fill="#D4AF37" strokeWidth="2.6" />
        </g>
      </g>
    </svg>
  )
}
