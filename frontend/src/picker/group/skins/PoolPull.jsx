import { useEffect, useMemo, useState } from 'react'
import { useT } from '../../../components/LangContext.jsx'
import GroupDesk from './GroupDesk.jsx'
import { landTimes, poolOffsets } from '../groupSkins.js'
import { HOLD_MS } from '../../pick/skins.js'

// Pool pull: the names start scattered like the chips of the waiting stage and are pulled, one after another, into their groups.
export default function PoolPull({ groups, word, ms, onDone }) {
  const tr = useT()
  const times = useMemo(() => landTimes(groups, ms), [groups, ms])
  const offs = useMemo(() => poolOffsets(groups, groups.flat().length + 7), [groups])
  const [go, setGo] = useState(false)
  useEffect(() => { const ts = [setTimeout(() => setGo(true), 60), setTimeout(onDone, ms + HOLD_MS)]; return () => ts.forEach(clearTimeout) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const dur = Math.max(300, Math.round(ms * 0.14))
  return (
    <GroupDesk groups={groups} word={word} tr={tr} place={(g, i) => {
      const o = offs[g][i]
      return { className: `sk-gpool${go ? ' go' : ''}`, style: { transform: go ? 'none' : `translate(${o.x}px, ${o.y}px) rotate(${o.tilt}deg)`, opacity: go ? 1 : 0.55, transitionDuration: `${dur}ms`, transitionDelay: go ? `${times[g][i]}ms` : '0ms' } }
    }} />
  )
}
