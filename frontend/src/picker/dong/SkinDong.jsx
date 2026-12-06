import { useEffect, useState } from 'react'
import Dong from '../../components/Dong.jsx'
import { useDong } from '../../components/DongContext.jsx'
import { useT } from '../../components/LangContext.jsx'
import { CHEER, cheerKey, cheerLine, cheerShows } from './dongLines.js'
import './skinDong.css'

// S22c: Dong cheers in the corner of a skin while it plays (happy mood, arms up, jumping, little stars) and jumps higher at the reveal.
// kind: 'pick' | 'groups'. skin: the skin id, so his words fit what is on screen (slot: "Pull the lever!", claw: "Steady... steady..."). phase: 'play' | 'reveal'. He follows the app's Dong volume (Off: not shown; Only important or muted: no bubble).
// The words never name the pick. Decorative (aria-hidden): the overlay announces the result itself. Still under reduced motion (css).
const STARS = Array.from({ length: 8 }, (_x, n) => { const a = (n / 8) * Math.PI * 2; return { '--x': `${Math.round(Math.cos(a) * 58)}px`, '--y': `${Math.round(-30 + Math.sin(a) * 46)}px`, '--d': `${n * 0.14}s` } })

export default function SkinDong({ kind = 'pick', skin = '', phase = 'play', muted = false }) {
  const tr = useT()
  const { queue } = useDong()
  const volume = queue?.mode || 'on'
  const reveal = phase === 'reveal'
  const key = cheerKey(reveal ? `${kind}Done` : kind, skin)
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const len = (CHEER[key] || []).length
    if (len < 2) return undefined
    const t = setInterval(() => setN((v) => v + 1), reveal ? 1500 : 1900)
    return () => clearInterval(t)
  }, [key, reveal])
  if (!cheerShows(volume)) return null
  const line = cheerLine(key, { volume, muted }, { n, tr })
  return (
    <div className={`sk-dong${reveal ? ' is-reveal' : ''}`} aria-hidden="true">
      <div className="sk-dong-jump">
        <i className="sk-dong-floor" />
        {STARS.map((s, i) => <i key={i} className="sk-dong-star" style={s} />)}
        <Dong mood="happy" size={92} title={tr('Dong')} />
      </div>
      {line && <p className="sk-dong-say" key={line}><b>{tr('Dong')}</b>{line}</p>}
    </div>
  )
}
