import { useCallback, useEffect, useRef, useState } from 'react'
import { dealGroups, groupWord, planGroups } from './groupTools.js'
import { DEAL_MS, DEFAULT_BY, DEFAULT_VALUE, cleanBy, cleanValue, dealSummary, tapItem } from './groupRun.js'
import { itemsSig } from '../pick/round.js'
import { effectiveGskin, sampleGroups } from './groupSkins.js'

const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => { try { localStorage.setItem(k, String(v)) } catch { /* private mode */ } }

// Make groups (Instant): setup kept on this device, the deal round by round, tap two items to swap.
// `say` is Dong's say(event, vars, phase). `still` = no motion: the groups show at once.
export default function useGroups({ items, still, say, gskin = 'instant', speed = 'normal', active = true }) {
  const sig = itemsSig(items)
  const [by, setByState] = useState(() => cleanBy(read('picker.groups.by') || DEFAULT_BY))
  const [value, setValueState] = useState(() => cleanValue(read('picker.groups.by'), read('picker.groups.value') || DEFAULT_VALUE))
  const [word, setWordState] = useState(() => groupWord(read('picker.groups.word')))
  const [groups, setGroups] = useState(null)     // arrays of item ids, or null
  const [round, setRound] = useState(0)
  const [rounds, setRounds] = useState(0)
  const [phase, setPhase] = useState('idle')     // idle | dealing | dealt
  const [sel, setSel] = useState(null)
  const [play, setPlay] = useState(null)       // a group skin is showing: { skin, ms, groups, word, key, finish }
  const timers = useRef([]); const live = useRef({ items })
  live.current = { items }
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  useEffect(() => clear, [])
  useEffect(() => { clear(); setGroups(null); setPhase('idle'); setSel(null); setRound(0); setPlay(null) }, [sig])
  useEffect(() => { if (!active) { clear(); setPlay(null); setPhase((p) => (p === 'idle' ? p : 'dealt')) } }, [active])

  const setBy = useCallback((v) => { const b = cleanBy(v); setByState(b); write('picker.groups.by', b); setValueState((x) => { const c = cleanValue(b, b === 'count' ? Math.min(x, 50) : x); write('picker.groups.value', c); return c }) }, [])
  const setValue = useCallback((v) => { const c = cleanValue(by, v); setValueState(c); write('picker.groups.value', c) }, [by])
  const setWord = useCallback((v) => { const c = groupWord(v); setWordState(c); write('picker.groups.word', c) }, [])

  const on = items.filter((i) => i.on).length
  const plan = planGroups(on, by, value)
  const sum = dealSummary(plan.sizes)

  const doDeal = useCallback(() => {
    if (phase === 'dealing' || phase === 'playing') return
    clear(); setSel(null)
    const r = dealGroups(live.current.items, by, value)
    if (r.error) return
    const done = () => {
      setPhase('dealt')
      const s = dealSummary(r.groups.map((g) => g.length))
      if (s.n > 1) say(s.even ? 'groupsDealt' : 'groupsUneven', { n: s.n, size: s.size, small: s.small }, 'revealed')
    }
    setGroups(r.groups); setRounds(r.rounds)
    const kind = effectiveGskin(gskin, still)
    if (kind !== 'instant') {
      const by = new Map(live.current.items.map((i) => [i.id, i.text]))
      setPhase('playing'); setRound(r.rounds); say('drawing', {}, 'drawing')
      setPlay({ skin: kind, speed, groups: r.groups.map((g) => g.map((id) => by.get(id) || '')), word, key: Date.now(), finish: () => { clear(); setPlay(null); done() } })
      return
    }
    if (still) { setRound(r.rounds); done(); return }
    setPhase('dealing'); setRound(0)
    for (let k = 1; k <= r.rounds; k++) {
      timers.current.push(setTimeout(() => {
        setRound(k); say('dealing', { round: k, rounds: r.rounds }, 'drawing')
        if (k === r.rounds) timers.current.push(setTimeout(done, DEAL_MS))
      }, k * DEAL_MS))
    }
  }, [by, value, still, phase, say, gskin, speed, word])
  // Preview: the chosen skin with a sample of the plan; nothing is dealt.
  const doPreview = useCallback(() => {
    const kind = effectiveGskin(gskin, still)
    if (kind === 'instant' || phase === 'dealing' || phase === 'playing') return
    const names = live.current.items.filter((i) => i.on).map((i) => i.text)
    const pl = planGroups(names.length, by, value)
    if (pl.error) return
    setPlay({ skin: kind, speed, groups: sampleGroups(names, pl.sizes), word, key: Date.now(), finish: () => setPlay(null) })
  }, [gskin, still, phase, by, value, speed, word])
  const finishPlay = useCallback(() => { if (play) play.finish() }, [play])
  const doClear = useCallback(() => { clear(); setPlay(null); setGroups(null); setPhase('idle'); setSel(null); setRound(0) }, [])
  const tap = useCallback((p) => {
    if (phase !== 'dealt' || !groups) return
    const r = tapItem(groups, sel, p)
    setGroups(r.groups); setSel(r.sel)
    if (r.swapped) say('swapped', {}, 'revealed')
  }, [phase, groups, sel, say])

  return { by, value, word, setBy, setValue, setWord, groups, round, rounds, phase, sel, plan, sum, doDeal, doClear, tap, dealing: phase === 'dealing' || phase === 'playing', play, finishPlay, doPreview, canPreview: effectiveGskin(gskin, still) !== 'instant' && !plan.error && on >= 2 && phase !== 'dealing' && phase !== 'playing' && !play, canDeal: !plan.error && on >= 2 && phase !== 'dealing' && phase !== 'playing' }
}
