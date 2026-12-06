import { useEffect, useMemo } from 'react'
import { useT } from '../../../components/LangContext.jsx'
import GroupDesk from './GroupDesk.jsx'
import { bursts, landTimes, moonShadow } from '../groupSkins.js'
import { moonPhase } from '../../../lib/sky.js'
import { HOLD_MS } from '../../pick/skins.js'

// Fireworks: a night strip with the app's own moon phase; bursts go off while the name cards fly down to the groups.
export default function Fireworks({ groups, word, ms, onDone }) {
  const tr = useT()
  const times = useMemo(() => landTimes(groups, ms), [groups, ms])
  const bs = useMemo(() => bursts(groups.flat().length + 3, 5, ms), [groups, ms])
  const moon = useMemo(() => { try { return moonShadow(moonPhase(new Date())) } catch { return moonShadow(null) } }, [])
  useEffect(() => { const t = setTimeout(onDone, ms + HOLD_MS); return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <GroupDesk groups={groups} word={word} tr={tr} place={(g, i) => ({ className: 'sk-gfly', style: { animationDelay: `${times[g][i]}ms` } })}>
      <div className="sk-night">
        <svg className="sk-moon" viewBox="0 0 40 40" focusable="false" aria-hidden="true">
          <defs><clipPath id="sk-moonclip"><circle cx="20" cy="20" r="16" /></clipPath></defs>
          <circle cx="20" cy="20" r="16" className="sk-moon-lit" />
          <circle cx={20 + (moon.waxing ? -1 : 1) * moon.shift * 16} cy="20" r="16" className="sk-moon-dark" clipPath="url(#sk-moonclip)" />
        </svg>
        {bs.map((b, i) => <span key={i} className={`sk-burst h${b.hue}`} style={{ left: `${b.x}%`, animationDelay: `${b.delay}ms` }}>{Array.from({ length: 8 }, (_, k) => <i key={k} style={{ '--a': `${k * 45}deg` }} />)}</span>)}
      </div>
    </GroupDesk>
  )
}
