import { useEffect, useMemo, useState } from 'react'
import { useT } from '../../../components/LangContext.jsx'
import GroupDesk from './GroupDesk.jsx'
import { landTimes } from '../groupSkins.js'
import { HOLD_MS } from '../../pick/skins.js'

// Card deal: a stack of paper cards at the top; the cards are dealt onto the group desks, round by round.
export default function CardDeal({ groups, word, ms, onDone }) {
  const tr = useT()
  const times = useMemo(() => landTimes(groups, ms), [groups, ms])
  const [go, setGo] = useState(false)
  useEffect(() => { const ts = [setTimeout(() => setGo(true), 40), setTimeout(onDone, ms + HOLD_MS)]; return () => ts.forEach(clearTimeout) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <GroupDesk groups={groups} word={word} tr={tr} place={(g, i) => ({ className: `sk-gdeal${go ? ' go' : ''}`, style: { animationDelay: `${times[g][i]}ms`, '--rot': `${((g * 7 + i * 5) % 9) - 4}deg` } })}>
      <i className="sk-gstack" />
    </GroupDesk>
  )
}
